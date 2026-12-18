# 01 全域搜尋（Command Palette ⌘K）

## 1. 目標與範圍

**要做**

- 在 workspace 內任何頁面按 `⌘K`（macOS）/ `Ctrl+K`（其他系統），或點側邊欄的搜尋按鈕，開啟搜尋面板。
- 同時搜尋**任務**與**文件**，分組顯示，鍵盤上下選擇、Enter 前往、Esc 關閉。
- 支援以任務編號搜尋，例如 `TF-42`、`#42`、`42`。

**不做**

- 跨 workspace 搜尋（搜尋範圍固定為目前 workspace）。
- 搜尋留言、附件檔名、成員。
- 搜尋結果頁（只做面板）。

## 2. 現況盤點

### 2.1 已存在的後端

| 項目 | 內容 | 位置 |
| --- | --- | --- |
| RPC `search_workspace(p_workspace_id, p_query, p_limit)` | 回傳 `kind (task\|doc), id, title, project_id, number, rank`；`security invoker`（套用呼叫者 RLS）；排除 `docs.is_archived = true`；`p_limit` 限制在 1～50 | `supabase/migrations/20261129000002_functions_triggers.sql:1050` |
| 執行權限 | 只授權給 `authenticated` | 同檔 `:1109`、`:1112` |
| 比對方式 | `title ILIKE '%q%'`（已跳脫 `%` `_` `\`）或 `search_vector @@ websearch_to_tsquery('simple', q)` | 同檔 `:1070-1090` |
| 排序 | `greatest(ts_rank(...), similarity(title, q))` 由高到低 | 同上 |
| 索引 | `tasks_search_idx`、`docs_search_idx`（GIN tsvector）；`tasks_title_trgm_idx`、`docs_title_trgm_idx`（GIN trigram） | `20261129000001_init_schema.sql:293-295`、`:387-388` |

### 2.2 已存在的前端

| 項目 | 內容 | 位置 |
| --- | --- | --- |
| `useTaskSearch` | 呼叫同一支 RPC，只取 `kind = 'task'`；文件 `/` 指令「連結任務」使用 | `src/hooks/queries/use-docs.ts:215` |
| `cmdk` 套件 | lockfile 版本 1.1.1；型別有 `shouldFilter`、`loop`、`Command.Dialog` | `package-lock.json` |
| `src/components/ui/command.tsx` | **不存在**（`src/components/ui/` 目前沒有 command 元件） | — |
| 任務深連結 | `/w/{slug}/projects/{projectId}?task={taskId}` 會開啟任務詳情 | `src/app/w/[slug]/projects/[projectId]/project-view.tsx:8`、`:59` |
| 文件頁 | `/w/{slug}/docs/{docId}` | `src/app/w/[slug]/docs/[docId]/page.tsx` |
| `useProjects` | 讀取 workspace 所有專案（含封存），可用來把 `project_id` 對應成 `key`、名稱、顏色 | `src/hooks/queries/use-projects.ts:22` |

### 2.3 已驗證的限制（中文內文）

以本機 PostgreSQL 16.15 實測 `simple` 設定（Supabase 實際版本未驗證，結果可能不同）：

| 查詢 | 結果 |
| --- | --- |
| `to_tsvector('simple','設計資料庫的權限 TeamFlow review')` | `'review':3 'teamflow':2 '設計資料庫的權限':1`（連續中文被當成一個詞） |
| 內文「設計資料庫的權限」搜「資料庫」 | `false` |
| 內文「設計資料庫的權限」搜完整「設計資料庫的權限」 | `true` |
| 內文 `review the migration` 搜 `migr` | `false`（無前綴比對） |
| `websearch_to_tsquery('simple','TF-42')` | `'tf' <-> '-42'`（無法對到任務編號） |

結論：

- **標題**：中英文部分字串都能搜到（走 `ILIKE`）。
- **任務描述 / 文件內文**：中文只能整段比對，英文只能整字比對。
- **任務編號**：目前 RPC 搜不到。

## 3. 資料模型

不新增資料表。提案新增一支 migration，**維持函式簽章與回傳欄位不變**（`useTaskSearch` 不需修改）。

### 3.1 Migration `20261218000010_search_v2.sql`（提案）

變更內容：

1. 加入任務編號比對：查詢字串符合 `^(?:[A-Za-z][A-Za-z0-9]{0,5}-|#)?(\d{1,9})$` 時，額外比對 `t.number = <數字>`，並給最高排序分數（例如 `rank = 2`）。
2. 【待決定 S-D1】是否排除封存專案的任務。
3. 【待決定 S-D2】是否支援中文內文部分字串。

```sql
-- 設計示意，尚未執行
create or replace function public.search_workspace(
  p_workspace_id uuid,
  p_query        text,
  p_limit        integer default 20
)
returns table (kind text, id uuid, title text, project_id uuid, number integer, rank real)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_q      text := trim(coalesce(p_query, ''));
  v_like   text := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_tsq    tsquery := websearch_to_tsquery('simple', v_q);
  v_number integer := (regexp_match(v_q, '^(?:[A-Za-z][A-Za-z0-9]{0,5}-|#)?(\d{1,9})$'))[1]::integer;
begin
  if v_q = '' then
    return;
  end if;

  return query
  select * from (
    select 'task'::text, t.id, t.title, t.project_id, t.number,
           case when t.number = v_number then 2::real
                else greatest(ts_rank(t.search_vector, v_tsq), extensions.similarity(t.title, v_q))::real
           end
    from public.tasks t
    where t.workspace_id = p_workspace_id
      and (t.number = v_number or t.title ilike v_like or t.search_vector @@ v_tsq)
    union all
    select 'doc'::text, d.id, d.title, d.project_id, null::integer,
           greatest(ts_rank(d.search_vector, v_tsq), extensions.similarity(d.title, v_q))::real
    from public.docs d
    where d.workspace_id = p_workspace_id
      and d.is_archived = false
      and (d.title ilike v_like or d.search_vector @@ v_tsq)
  ) r
  order by 6 desc
  limit least(greatest(p_limit, 1), 50);
end;
$$;
```

注意：

- `v_number` 為 NULL 時 `t.number = v_number` 為 NULL，不會影響其他條件。
- `\d{1,9}` 限制位數，避免轉 `integer` 溢位。
- `create or replace` 不會變更既有 `grant`；仍應在 migration 中重新寫一次 `revoke ... from public, anon` 與 `grant ... to authenticated`，與 000002 一致。
- 編號比對**不檢查前綴**是否等於專案 `key`（同一 workspace 的 `number` 唯一，見 `tasks_workspace_number_idx`），因此 `XX-42` 也會找到 42 號任務。

### 3.2 【待決定 S-D2】中文內文部分字串（可選）

| 方案 | 做法 | 代價 |
| --- | --- | --- |
| A. 維持現狀 | 內文中文只能整段比對 | 無 |
| B. 加 trigram 索引 | `create index ... on tasks using gin (description gin_trgm_ops)`、docs `content` 同樣處理；RPC 加 `or description ilike v_like` | 索引大小增加；文件自動儲存時每次寫入都要更新索引（寫入成本未量測） |

建議先採 A，上線後依使用回饋再決定。

## 4. API 設計

### 4.1 Client Hook：`useWorkspaceSearch`

位置：`src/hooks/queries/use-search.ts`（新檔）

```ts
export type SearchHit =
  | { kind: "task"; id: string; title: string; projectId: string; number: number; rank: number }
  | { kind: "doc"; id: string; title: string; projectId: string | null; rank: number };

export function useWorkspaceSearch(workspaceId: string, query: string): UseQueryResult<SearchHit[]>;
```

| 規則 | 值 |
| --- | --- |
| queryKey | `queryKeys.search(workspaceId, trimmed)` → `["workspace", id, "search", q]`（新增到 `src/lib/query-keys.ts`） |
| enabled | `trimmed.length > 0` |
| debounce | 200ms（在元件端 debounce 後再傳入 hook） |
| staleTime | 15 秒（與 `useTaskSearch` 一致） |
| placeholderData | `keepPreviousData`，輸入時列表不閃爍 |
| p_limit | 20 |
| 錯誤 | `throwIfError(error)`；面板顯示「搜尋失敗」，不 toast |

`useTaskSearch` 保持不動（或改成呼叫 `useWorkspaceSearch` 後過濾，二選一，不影響行為）。

### 4.2 不需要 Server Action 或 Route Handler

RPC 是 `security invoker`，瀏覽器直接以使用者身分呼叫即可，RLS 會擋掉無權限資料。

## 5. 頁面與流程

### 5.1 元件

| 元件 | 位置 | 說明 |
| --- | --- | --- |
| `Command*` UI 元件 | `src/components/ui/command.tsx`（新檔） | 包裝 `cmdk` 的 `Command`、`CommandInput`、`CommandList`、`CommandGroup`、`CommandItem`、`CommandEmpty`；樣式比照現有 `ui/` |
| `SearchPalette` | `src/components/search/search-palette.tsx`（新檔） | `Dialog` + `Command shouldFilter={false}`（結果由伺服器排序，不讓 cmdk 再過濾） |
| `SearchTrigger` | `src/components/search/search-trigger.tsx`（新檔） | 側邊欄按鈕，顯示快捷鍵提示 |
| 全域快捷鍵 | 掛在 `AppShell`（`src/components/workspace/app-shell.tsx`） | `keydown`：`(metaKey \|\| ctrlKey) && key === 'k'` → `preventDefault()` 後開啟 |
| 開關狀態 | `src/stores/ui-store.ts` 新增 `searchOpen` / `setSearchOpen` | 不需 persist |

### 5.2 流程

```mermaid
flowchart TD
    A[使用者按 ⌘K / Ctrl+K 或點搜尋按鈕] --> B[開啟 SearchPalette，游標在輸入框]
    B --> C{輸入是否為空}
    C -->|是| D[顯示提示：可搜尋任務、文件、編號]
    C -->|否| E[debounce 200ms]
    E --> F[呼叫 search_workspace RPC]
    F --> G{回應}
    G -->|錯誤| H[顯示搜尋失敗，可重試]
    G -->|0 筆| I[顯示找不到結果]
    G -->|有結果| J[分組顯示：任務 / 文件]
    J --> K[方向鍵選擇，Enter 確認]
    K --> L{kind}
    L -->|task| M["router.push(/w/slug/projects/projectId?task=id)"]
    L -->|doc| N["router.push(/w/slug/docs/id)"]
    M --> O[關閉面板]
    N --> O
```

### 5.3 顯示規則

| 類型 | 左側 | 主文字 | 右側 |
| --- | --- | --- | --- |
| 任務 | 專案色點 | `{project.key}-{number} {title}` | 專案名稱；封存專案加「已封存」標記 |
| 文件 | `doc.icon` 或預設文件圖示 | `title` | 所屬專案名稱（`project_id` 有值時） |

- `project_id` 對應不到 `useProjects` 快取時（例如快取尚未載入），只顯示 `#{number} {title}`。
- 查詢字串在標題中的位置以 `<mark>` 標示（只做大小寫不敏感的字串比對，不做斷詞）。

### 5.4 快捷鍵衝突

文件編輯器（`src/components/docs/doc-editor.tsx`）是 `textarea`。`⌘K` 在編輯器中**也開啟搜尋**；若日後編輯器要用 `⌘K` 插入連結，需在 editor 內 `stopPropagation`。【待決定 S-D3】

## 6. 錯誤代碼與 i18n

不新增 DB 錯誤代碼。新增 i18n（`messages/zh-TW.json`、`messages/en.json`）：

| key | zh-TW | en |
| --- | --- | --- |
| `search.open` | 搜尋 | Search |
| `search.placeholder` | 搜尋任務、文件或編號（例如 TF-42） | Search tasks, docs or IDs (e.g. TF-42) |
| `search.groupTasks` | 任務 | Tasks |
| `search.groupDocs` | 文件 | Docs |
| `search.empty` | 找不到符合的結果 | No results |
| `search.failed` | 搜尋失敗，請再試一次 | Search failed. Please try again. |
| `search.hint` | 輸入關鍵字開始搜尋 | Type to search |
| `search.archived` | 已封存 | Archived |

## 7. 驗收標準

| # | 條件 | 驗證方式 |
| --- | --- | --- |
| S1 | 在 `/w/{slug}` 下任何頁面按 `⌘K` / `Ctrl+K` 開啟面板；瀏覽器預設行為被阻止 | 手動：首頁、專案頁、文件頁、設定頁各測一次 |
| S2 | 輸入英文標題部分字串（例如 `migr`）可找到標題含 `migration` 的任務 | 手動 |
| S3 | 輸入中文標題部分字串可找到任務與文件 | 手動 |
| S4 | 輸入 `TF-42`、`#42`、`42` 都能找到 42 號任務且排第一（需套用 3.1 migration） | SQL：`select * from search_workspace('<ws>', 'TF-42')` |
| S5 | 封存的文件不會出現 | 手動：封存一份文件後搜尋其標題 |
| S6 | 使用者 A 以 workspace B 的 id 呼叫 RPC，回傳 0 筆 | SQL：以 A 的 JWT 呼叫 |
| S7 | 輸入 `%`、`_`、`\` 不會造成全部比對 | 手動 / SQL |
| S8 | 選擇任務後網址為 `/w/{slug}/projects/{projectId}?task={id}` 且詳情面板開啟 | 手動 |
| S9 | 選擇文件後進入文件頁 | 手動 |
| S10 | 鍵盤：↑↓ 移動、Enter 前往、Esc 關閉，焦點回到原本元素 | 手動 |
| S11 | 連續快速輸入時只送出最後一次查詢（debounce） | DevTools Network |
| S12 | `useTaskSearch`（文件 `/` 指令連結任務）行為不變 | 手動：在文件中插入任務連結 |
| S13 | `npm run typecheck`、`npm run lint`、`npm run build` 通過 | CI / 本機 |
| S14 | 中英文介面文字完整，無缺 key | 切換語系檢查 |

## 8. 【待決定】清單

| # | 問題 | 選項 | 建議 |
| --- | --- | --- | --- |
| S-D1 | 封存專案的任務要不要出現在結果 | a. 出現並標「已封存」 b. 不出現 | a：目前 RPC 就是包含；不需改 SQL |
| S-D2 | 中文內文部分字串搜尋 | 見 §3.2 | 先不做 |
| S-D3 | 文件編輯器內 `⌘K` 行為 | a. 開搜尋 b. 編輯器保留給其他功能 | a（目前編輯器沒有使用 `⌘K`，依 `doc-editor.tsx` 現況） |
| S-D4 | 是否加入「導覽指令」（前往專案列表、文件、設定） | a. 加 b. 不加 | 可之後再加，不影響本規格 |

## 9. Review 檢查重點

- [ ] RPC 仍為 `security invoker`，且 `grant` 只給 `authenticated`。
- [ ] 函式簽章與回傳欄位未變，`src/types/database.ts` 不需重新產生（若有變動需重新產生並 commit）。
- [ ] `Command` 有設定 `shouldFilter={false}`，否則 cmdk 會用輸入字串再過濾伺服器結果，造成編號搜尋被濾掉。
- [ ] 快捷鍵 listener 在 `AppShell` unmount 時移除。
- [ ] 沒有在 `onKeyDown` 中攔截輸入法（IME）組字中的 Enter（`event.nativeEvent.isComposing`）。
- [ ] 查詢字串沒有被拼接進 SQL 以外的地方（RPC 參數化）。
- [ ] 中英文 i18n 同步。
