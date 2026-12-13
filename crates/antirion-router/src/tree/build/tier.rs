//! `tier` nodes: the enabled Models carrying a tier become the node's members, each inlined as
//! its route tree under a member node that stops serving at the Model's end of life. Members are
//! ordered by `tier_weight` (descending) for `fallback` and `weighted` strategies, else by model
//! name. A Model served by a disabled named route is not a member.

use std::sync::Arc;

use antirion_config::{DetailCode, DocPath};
use antirion_core::UtcMicros;
use serde_json::Value;

use super::{Builder, error};
use crate::model_filter::{model_matches_filter, parse_model_filter};
use crate::tree::{Algorithm, NodeKind, TierSpec};

/// Whether a Model's own tree is a tier node: its inline target, or the root of its named route.
fn tier_weight(m: &Value) -> u32 {
    m.get("tier_weight")
        .and_then(Value::as_u64)
        .and_then(|w| u32::try_from(w).ok())
        .unwrap_or(1)
}

fn targets_a_tier(doc: &Value, m: &Value) -> bool {
    let is_tier = |t: Option<&Value>| t.and_then(|t| t.get("type")).and_then(Value::as_str) == Some("tier");
    if is_tier(m.get("target")) {
        return true;
    }
    m.get("route")
        .and_then(Value::as_str)
        .and_then(|r| doc.pointer("/routes")?.get(r)?.get("tree"))
        .is_some_and(|t| is_tier(Some(t)))
}

impl Builder<'_, '_> {
    pub(super) fn tier(
        &mut self,
        index: usize,
        obj: &serde_json::Map<String, Value>,
        at: &DocPath,
        path: &str,
        depth: usize,
    ) -> usize {
        let tier = obj
            .get("tier")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned();
        if !crate::tier_known(self.cx.doc, &tier) {
            error(
                self.cx.errors,
                &at.key("tier"),
                DetailCode::UnresolvedReference,
                "the tier is neither built in nor declared in routing.tiers",
            );
        }
        let include_preview = obj
            .get("include_preview")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let mut filter = parse_model_filter(obj.get("model_filter"));
        for ancestor in &self.route_model_filters {
            filter = ancestor.clone().intersect(filter);
        }
        let filter_active = filter.is_active();
        let (strategy, selects) = match obj.get("strategy").and_then(Value::as_str) {
            Some("least_latency") => (
                "least_latency",
                NodeKind::LeastLatency {
                    decay: self.cx.default_decay,
                },
            ),
            Some("least_busy") => (
                "least_busy",
                NodeKind::LeastBusy { cluster: false },
            ),
            Some("weighted") => (
                "weighted",
                NodeKind::Weighted {
                    algorithm: Algorithm::SmoothWrr,
                    sticky: None,
                    experiment: None,
                    canary: None,
                },
            ),
            Some("fallback") => ("fallback", NodeKind::Fallback),
            _ => ("least_cost", NodeKind::LeastCost),
        };
        let doc = self.cx.doc;
        let mut members: Vec<(&String, &Value)> = doc
            .get("models")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .filter(|(name, m)| {
                let state = m.pointer("/lifecycle/state").and_then(Value::as_str);
                m.get("tier").and_then(Value::as_str) == Some(tier.as_str())
                    && m.get("enabled").and_then(Value::as_bool) != Some(false)
                    && !m
                        .get("route")
                        .and_then(Value::as_str)
                        .is_some_and(|r| crate::route_off(doc, r))
                    && (include_preview || state != Some("preview"))
                    && !targets_a_tier(doc, m)
                    && (!filter_active
                        || self
                            .cx
                            .trees
                            .get(m.get("route").and_then(Value::as_str).unwrap_or(name.as_str()))
                            .map(|(t, _)| *t)
                            .is_some_and(|tree| model_matches_filter(doc, m, tree, &filter)))
            })
            .collect();
        let by_weight = matches!(strategy, "fallback" | "weighted");
        members.sort_unstable_by(|a, b| {
            if by_weight {
                tier_weight(b.1)
                    .cmp(&tier_weight(a.1))
                    .then_with(|| a.0.cmp(b.0))
            } else {
                a.0.cmp(b.0)
            }
        });
        let mut children = Vec::new();
        for (name, m) in members {
            if self.stack.contains(name) {
                continue;
            }
            let tree_name = m.get("route").and_then(Value::as_str).unwrap_or(name);
            let Some(tree) = self.cx.trees.get(tree_name).map(|(t, _)| *t) else {
                continue;
            };
            let member = self.nodes.len();
            let member_path = format!("{path}/{name}");
            self.nodes.push(crate::tree::Node {
                kind: NodeKind::Member {
                    model: name.clone(),
                    eol_at: m
                        .pointer("/lifecycle/eol_at")
                        .and_then(Value::as_str)
                        .and_then(|t| UtcMicros::parse_rfc3339(t).ok()),
                },
                parent: Some(index),
                children: Vec::new(),
                weight: tier_weight(m),
                segment: Some(name.clone()),
                path: member_path.clone(),
                params: None,
                policies: None,
                mirror: None,
                state_key: String::new(),
                tags: Vec::new(),
                body_edit: None,
            });
            // A member's tree reports its own errors where it is declared.
            let reported = self.cx.errors.len();
            self.stack.push(name.clone());
            let root_id = tree.get("id").and_then(Value::as_str).map(str::to_owned);
            let child = self.node(tree, at, Some(member), root_id, &member_path, depth + 1, false);
            self.stack.pop();
            self.cx.errors.truncate(reported);
            if let Some(n) = self.nodes.get_mut(member) {
                n.children = vec![child];
            }
            self.finish(member);
            children.push(member);
        }
        if let Some(n) = self.nodes.get_mut(index) {
            n.kind = NodeKind::Tier(Arc::new(TierSpec {
                tier,
                strategy,
                selects: Box::new(selects),
            }));
            n.children = children;
        }
        self.finish(index);
        index
    }
}
