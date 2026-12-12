// =============================================================================
// 文件的純函式工具：樹狀排列、任務連結的產生與解析
// =============================================================================

interface TreeItem {
  id: string;
  parent_id: string | null;
  position: number;
}

export interface FlatDocNode<T extends TreeItem> {
  doc: T;
  depth: number;
}

/**
 * 把文件依 parent_id 展開成「深度優先」的扁平清單（附縮排深度）。
 * 上層不在清單內的文件（例如上層被刪除或在別的篩選條件下）視為最上層。
 */
export function flattenDocTree<T extends TreeItem>(docs: T[]): FlatDocNode<T>[] {
  const ids = new Set(docs.map((doc) => doc.id));
  const childrenOf = new Map<string | null, T[]>();
  for (const doc of docs) {
    const key = doc.parent_id && ids.has(doc.parent_id) ? doc.parent_id : null;
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), doc]);
  }

  const result: FlatDocNode<T>[] = [];
  const visited = new Set<string>();
  const walk = (parentId: string | null, depth: number): void => {
    const children = [...(childrenOf.get(parentId) ?? [])].sort((a, b) => a.position - b.position);
    for (const doc of children) {
      if (visited.has(doc.id)) continue; // 防止資料異常造成無限遞迴
      visited.add(doc.id);
      result.push({ doc, depth });
      walk(doc.id, depth + 1);
    }
  };
  walk(null, 0);
  return result;
}

/** 從文件往上找出所有上層（由最上層排到直接上層） */
export function getAncestors<T extends TreeItem>(docs: T[], docId: string): T[] {
  const byId = new Map(docs.map((doc) => [doc.id, doc]));
  const chain: T[] = [];
  const seen = new Set<string>([docId]);
  let current = byId.get(docId)?.parent_id ?? null;
  while (current && !seen.has(current)) {
    seen.add(current);
    const parent = byId.get(current);
    if (!parent) break;
    chain.unshift(parent);
    current = parent.parent_id;
  }
  return chain;
}

/** 任務連結的 Markdown：[WEB-12 標題](/w/{slug}/projects/{projectId}?task={taskId}) */
export function taskLinkMarkdown(input: { slug: string; projectId: string; taskId: string; label: string }): string {
  const label = input.label.replace(/[[\]]/g, "");
  return `[${label}](/w/${input.slug}/projects/${input.projectId}?task=${input.taskId})`;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TASK_LINK_PATTERN = new RegExp(`\\]\\(/w/[^/)\\s]+/projects/${UUID}\\?task=(${UUID})\\)`, "gi");

/** 解析文件內容中所有任務連結的任務 id（已去重、轉小寫） */
export function extractLinkedTaskIds(content: string): string[] {
  const ids = new Set<string>();
  for (const match of content.matchAll(TASK_LINK_PATTERN)) {
    if (match[1]) ids.add(match[1].toLowerCase());
  }
  return [...ids];
}
