//! Narrowing tier members (and route subtrees) by routing labels and deployment operations.

use std::collections::HashSet;

use serde_json::Value;

/// Placement and pace labels the console sets on Models (`labels` on the Model).
const PLACEMENT_LOCAL: &str = "local";
const PACE_ULTRA: &str = "ultra";
const PACE_FAST: &str = "fast";
/// Legacy pace labels still honoured when matching.
const PACE_LEGACY_ULTRA: [&str; 1] = ["fastest"];
const PACE_LEGACY_FAST: [&str; 2] = ["faster", "fastest"];

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ModelFilter {
    pub placement: Option<Placement>,
    pub pace: Option<Pace>,
    /// Every label must be present on the Model.
    pub labels: Vec<String>,
    /// Every operation class must be supported by at least one deployment leaf of the Model.
    pub operations: Vec<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Placement {
    Cloud,
    Local,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pace {
    Ultra,
    Fast,
    Standard,
}

impl ModelFilter {
    #[must_use]
    pub fn is_active(&self) -> bool {
        self.placement.is_some()
            || self.pace.is_some()
            || !self.labels.is_empty()
            || !self.operations.is_empty()
    }

    #[must_use]
    pub fn intersect(self, other: Self) -> Self {
        let placement = match (self.placement, other.placement) {
            (None, p) | (p, None) => p,
            (Some(a), Some(b)) => (a == b).then_some(a),
        };
        let pace = match (self.pace, other.pace) {
            (None, p) | (p, None) => p,
            (Some(a), Some(b)) => (a == b).then_some(a),
        };
        let mut labels = self.labels;
        labels.extend(other.labels);
        labels.sort_unstable();
        labels.dedup();
        let mut operations = self.operations;
        operations.extend(other.operations);
        operations.sort_unstable();
        operations.dedup();
        Self {
            placement,
            pace,
            labels,
            operations,
        }
    }
}

#[must_use]
pub fn parse_model_filter(v: Option<&Value>) -> ModelFilter {
    let Some(Value::Object(o)) = v else {
        return ModelFilter::default();
    };
    let placement = o.get("placement").and_then(Value::as_str).and_then(|s| match s {
        "local" => Some(Placement::Local),
        "cloud" => Some(Placement::Cloud),
        _ => None,
    });
    let pace = o.get("pace").and_then(Value::as_str).and_then(|s| match s {
        "ultra" => Some(Pace::Ultra),
        "fast" => Some(Pace::Fast),
        "standard" => Some(Pace::Standard),
        _ => None,
    });
    let labels = o
        .get("labels")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_owned)
        .collect();
    let operations = o
        .get("operations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_owned)
        .collect();
    ModelFilter {
        placement,
        pace,
        labels,
        operations,
    }
}

#[must_use]
pub fn model_labels(m: &Value) -> HashSet<&str> {
    m.get("labels")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect()
}

#[must_use]
pub fn model_matches_filter(doc: &Value, m: &Value, tree: &Value, filter: &ModelFilter) -> bool {
    if !filter.is_active() {
        return true;
    }
    let labels = model_labels(m);
    if let Some(p) = filter.placement {
        let local = labels.contains(PLACEMENT_LOCAL);
        match p {
            Placement::Local if !local => return false,
            Placement::Cloud if local => return false,
            _ => {}
        }
    }
    if let Some(pace) = filter.pace {
        if !pace_matches(&labels, pace) {
            return false;
        }
    }
    for l in &filter.labels {
        if !labels.contains(l.as_str()) {
            return false;
        }
    }
    if !filter.operations.is_empty() {
        let ops = model_operations(doc, tree);
        if !filter.operations.iter().all(|o| ops.contains(o.as_str())) {
            return false;
        }
    }
    true
}

fn pace_matches(labels: &HashSet<&str>, pace: Pace) -> bool {
    let has_ultra = labels.contains(PACE_ULTRA) || PACE_LEGACY_ULTRA.iter().any(|l| labels.contains(*l));
    let has_fast = labels.contains(PACE_FAST) || PACE_LEGACY_FAST.iter().any(|l| labels.contains(*l));
    match pace {
        Pace::Ultra => has_ultra,
        Pace::Fast => has_fast && !has_ultra,
        Pace::Standard => !has_ultra && !has_fast,
    }
}

fn model_operations(doc: &Value, tree: &Value) -> HashSet<String> {
    let mut deps = HashSet::new();
    deployments_in_tree(tree, &mut deps);
    let mut out = HashSet::new();
    let deployments = doc.get("deployments").and_then(Value::as_object);
    for d in deps {
        let Some(spec) = deployments.and_then(|m| m.get(&d)) else {
            continue;
        };
        if spec
            .pointer("/capabilities/unrestricted")
            .and_then(Value::as_bool)
            == Some(true)
        {
            return all_operation_classes();
        }
        if let Some(list) = spec.pointer("/capabilities/operations").and_then(Value::as_array) {
            for o in list {
                if let Some(s) = o.as_str() {
                    out.insert(s.to_owned());
                }
            }
        }
        if spec.pointer("/capabilities/vision").and_then(Value::as_bool) == Some(true) {
            out.insert("vision".to_owned());
        }
        if out.is_empty() {
            let upstream = spec.get("model").and_then(Value::as_str).unwrap_or_default();
            for o in infer_operations(upstream) {
                out.insert(o);
            }
        }
    }
    out
}

fn all_operation_classes() -> HashSet<String> {
    [
        "generate", "embed", "image_generate", "vision", "transcribe", "speech", "moderate", "rerank",
        "count_tokens", "files", "batches", "realtime", "systemone", "decide", "audio_task",
        "custom",
    ]
    .iter()
    .map(|s| (*s).to_owned())
    .collect()
}

fn infer_operations(upstream: &str) -> Vec<String> {
    let u = upstream.to_ascii_lowercase();
    if u.contains("rerank") {
        return vec!["rerank".into()];
    }
    if u.contains("embed") {
        return vec!["embed".into()];
    }
    if u.contains("whisper") || u.contains("transcrib") {
        return vec!["transcribe".into()];
    }
    if u.contains("tts") || u.contains("speech") {
        return vec!["speech".into()];
    }
    if u.contains("dall-e")
        || u.contains("imagen")
        || u.contains("flux")
        || u.contains("stable-diffusion")
        || u.contains("image")
    {
        return vec!["image_generate".into()];
    }
    if u.contains("clef") || u.contains("systemone") || u.contains("jev") || u.contains("decision") {
        return vec!["decide".into()];
    }
    vec!["generate".into()]
}

fn deployments_in_tree(v: &Value, out: &mut HashSet<String>) {
    match v {
        Value::String(s) => {
            out.insert(s.clone());
        }
        Value::Object(o) => {
            if let Some(d) = o.get("deployment").and_then(Value::as_str) {
                out.insert(d.to_owned());
            }
            if let Some(children) = o.get("children").and_then(Value::as_array) {
                for c in children {
                    deployments_in_tree(c, out);
                }
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn placement_and_pace_from_labels() {
        let m = |labels: &[&str]| json!({"labels": labels});
        let f_local = ModelFilter {
            placement: Some(Placement::Local),
            ..ModelFilter::default()
        };
        assert!(model_matches_filter(&json!({}), &m(&["local"]), &json!("a"), &f_local));
        assert!(!model_matches_filter(&json!({}), &m(&[]), &json!("a"), &f_local));

        let f_ultra = ModelFilter {
            pace: Some(Pace::Ultra),
            ..ModelFilter::default()
        };
        assert!(model_matches_filter(&json!({}), &m(&["ultra"]), &json!("a"), &f_ultra));
        assert!(model_matches_filter(&json!({}), &m(&["fastest"]), &json!("a"), &f_ultra));
        assert!(!model_matches_filter(&json!({}), &m(&["fast"]), &json!("a"), &f_ultra));
    }

    #[test]
    fn operations_from_deployment_capabilities() {
        let doc = json!({
            "deployments": {"d": {"capabilities": {"operations": ["embed"]}}},
        });
        let tree = json!({"deployment": "d"});
        let f = ModelFilter {
            operations: vec!["embed".into()],
            ..ModelFilter::default()
        };
        assert!(model_matches_filter(&doc, &json!({}), &tree, &f));
        let f2 = ModelFilter {
            operations: vec!["generate".into()],
            ..ModelFilter::default()
        };
        assert!(!model_matches_filter(&doc, &json!({}), &tree, &f2));
    }
}