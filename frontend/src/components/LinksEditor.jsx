import { useState } from "react";
import { Check, Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import { getLinkTypeIcon } from "../linkIcons";

function normalizeUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export default function LinksEditor({ links, onChange }) {
  const [linkName, setLinkName] = useState("");
  const [url, setUrl] = useState("");
  const [localError, setLocalError] = useState("");
  const [copiedKey, setCopiedKey] = useState(null);

  const entries = Object.entries(links || {});
  const resolvedKey = linkName.trim();

  function handleAdd() {
    const k = resolvedKey;
    const u = normalizeUrl(url);
    if (!k) {
      setLocalError("Enter a link name (e.g. frontend, backend, repo)");
      return;
    }
    if (!u) {
      setLocalError("Enter a URL (e.g. https://...)");
      return;
    }
    setLocalError("");
    onChange({ ...(links || {}), [k]: u });
    setLinkName("");
    setUrl("");
  }

  function handleRemove(keyToRemove) {
    const next = { ...(links || {}) };
    delete next[keyToRemove];
    onChange(next);
  }

  async function handleCopy(k, v) {
    try {
      await navigator.clipboard.writeText(v);
      setCopiedKey(k);
      setTimeout(
        () => setCopiedKey((prev) => (prev === k ? null : prev)),
        1800,
      );
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="links-editor">
      {entries.length > 0 && (
        <div className="links-editor-list">
          {entries.map(([k, v]) => {
            const Icon = getLinkTypeIcon(k);
            return (
              <div key={k} className="links-editor-row">
                <div className="links-editor-info">
                  <Icon size={14} />
                  <strong className="link-label-tag">{k}</strong>
                  <a
                    href={v}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="muted-sm link-url-preview"
                  >
                    <span>{v}</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
                <button
                  type="button"
                  className="btn-icon xs"
                  onClick={() => handleCopy(k, v)}
                  title={`Copy ${k}`}
                >
                  {copiedKey === k ? <Check size={13} /> : <Copy size={13} />}
                </button>
                <button
                  type="button"
                  className="btn-icon danger xs"
                  onClick={() => handleRemove(k)}
                  title={`Remove ${k}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="links-editor-inputs">
        <input
          type="text"
          maxLength={40}
          list="link-name-suggestions"
          value={linkName}
          onChange={(e) => {
            setLinkName(e.target.value);
            setLocalError("");
          }}
          placeholder="Name (e.g. frontend, repo)"
          className="link-key-input"
        />
        <datalist id="link-name-suggestions">
          <option value="frontend" />
          <option value="backend" />
          <option value="repo" />
          <option value="docs" />
          <option value="design" />
        </datalist>
        <input
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setLocalError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder="https://..."
          className="link-url-input"
        />
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={handleAdd}
        >
          <Plus size={14} />
          <span>{links?.[resolvedKey] ? "Update" : "Add"}</span>
        </button>
      </div>
      {localError && <div className="muted-sm error-text">{localError}</div>}
    </div>
  );
}
