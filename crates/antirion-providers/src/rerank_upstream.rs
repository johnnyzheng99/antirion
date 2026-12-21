//! Self-hosted OpenAI-compatible rerank: `texts` body and `/rerank` (not `/v1/rerank`) on many hosts.

use crate::{DeploymentRt, ProviderType};

/// Whether the upstream rerank call should use the Infinity-style `texts` field.
#[must_use]
pub fn openai_compatible_rerank_texts(d: &DeploymentRt) -> bool {
    if d.provider.kind != ProviderType::OpenAiCompatible {
        return false;
    }
    let caps = &d.capabilities;
    if caps.speaks("rerank_texts") {
        return true;
    }
    if caps.speaks("rerank_documents") {
        return false;
    }
    let Some(host) = d
        .provider
        .base_url
        .as_deref()
        .and_then(|u| u.parse::<http::Uri>().ok())
        .and_then(|u| u.host().map(str::to_lowercase))
    else {
        return true;
    };
    !(host.contains("jina") || host == "api.voyageai.com" || host.ends_with(".voyageai.com"))
}