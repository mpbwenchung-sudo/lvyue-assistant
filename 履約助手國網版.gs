/**
 * 履約助手國網版（公開分享版，以 v76.9 為底）
 * 勞務委外案的履約管理網頁：整份貼到機關公務帳號的 Google Apps Script 就能架設。
 * 資料放在自己的 Google 試算表與雲端硬碟，AI 用國網（G-RapX）。
 *
 * 安裝方式：見同一個 repo 的 README.md；想讓 AI 帶著做，把「AI部署指引.md」和本檔一起交給它。
 * 使用前請先填下面的 GW_SETTINGS。本檔不含任何機關或個人資料。
 * 內容分四段：一、網頁與資料　二、自動流程　三、期程通知　四、網頁本體
 */

// ======================== 一、國網版網頁與資料 ========================
// 這一段是國網版自己的程式：把網頁架起來（doGet），並把網頁要的資料動作接到公務帳號自己的 Google 試算表與雲端硬碟。
//   資料　　全部放在試算表「履約助手國網版資料」：委外案件、契約基準、契約外事項三個分頁是主資料，
//   　　　　其他分頁（履約紀錄專用、調檔、例稿…）是網頁和下面第二段的自動流程交換資料用
//   AI　　　一律用國網（G-RapX，OpenAI 相容）。金鑰只存在使用者自己的瀏覽器，本程式不儲存、不記錄
//   函式名稱以 gw 開頭；結尾有底線的是內部用，網頁叫不到

// ---------------- 想指定資料夾才填這裡（不填就用 gwInstall 自動建的）----------------
// 貼資料夾 ID 或整個資料夾網址都可以。填好後執行一次 gwInstall，程式會把它記下來；
// 之後換新版程式時這裡留空也沒關係，會沿用上次記下的位置。要換位置：重新填、再執行一次 gwInstall。
const GW_SETTINGS = {
  // ---- 資料夾（可先全部留空）----
  rootFolderId: '',     // 請填入委外案總資料夾的 ID 或網址；不填就由 gwInstall 自動建立
  templateRootId: '',   // 請填入採購單位公版例稿資料夾的 ID 或網址；沒有就留空（例稿同步不啟動）
  // ---- 擬公文時帶入的機關資料（不填會顯示 ○○ 或「請填入…」）----
  orgName: '',          // 請填入機關全銜，例如「○○部」
  unitName: '',         // 請填入承辦單位，例如「○○司」
  orgAddress: '',       // 請填入機關地址（含郵遞區號）
  contactName: '',      // 請填入聯絡人姓名
  contactTel: '',       // 請填入聯絡電話
  contactMail: '',      // 請填入電子郵件
  docWord: '',          // 請填入發文字號的「字」，例如「○○字」
  headTitle: '',        // 請填入函稿署名，例如「部長　○○○」
};
// ---------------------------------------------------------------------------------

const GW_VERSION = '國網版（依正式版 v76.3）';
const GW_API = 'https://app.g-rapx.com/v1';
const GW_TZ = 'Asia/Taipei';
const GW_HOME = '履約助手國網版';
const GW_BOOK = '履約助手國網版資料';

// 三個主資料分頁的欄位（第一列欄名）。網頁寫入沒列在這裡的欄位時，會自動在最右邊加一欄
const GW_DB = {
  '委外案件': ['ID', '案件', '案件全名', '契約編號', '廠商', '契約總價', '履約狀態', '履約期間起', '履約期間迄', '決標日', '契約生效日', '起算點', '起算規定', '指定起算日', '匯款資訊', '進度權重', '代表色', '內文'],
  '契約基準': ['ID', '所屬案件', '案件（參考）', '項目', '類型', '狀態', '期限', '推算日期', '實際日期', '金額', '依據', '期限規則', '推算依據', '付款條件', '經費科目', '備註', '內文'],
  '契約外事項': ['ID', '所屬案件', '案件（參考）', '事件', '類型', '狀態', '起始日', '期限', '關聯階段', '資料夾', '紀錄', '內文'],
};
const GW_DATE = ['決標日', '契約生效日', '指定起算日', '期限', '推算日期', '實際日期', '起始日'];   // 日期欄：一律西元 yyyy-mm-dd
const GW_RANGE = ['履約期間'];                    // 有起迄的日期：分成「…起」「…迄」兩欄
const GW_REL = ['所屬案件'];                      // 關聯欄：存「委外案件」的 ID
const GW_NUM = ['契約總價', '金額'];               // 數字欄
const GW_HELP = '案件（參考）';                    // 方便人看的案件簡稱，程式不讀
const GW_SET_TAB = '設定', GW_TRASH_TAB = '垃圾桶', GW_NT_KEY = '期程通知設定';
const GW_TEXT_MAX = 45000;                        // 試算表一格最多 5 萬字，內文超過就接到「內文2」「內文3」…

// 交換資料用的分頁（欄名要和網頁、第二段的自動流程一致）
const GW_SYNC_HEAD = ['建檔時間', '檔案ID', '案號資料夾', '階段資料夾', '檔名', '檔名日期', '文別', '案名（內文）', '案號（內文）', '來文機關／廠商', '發文字號', '發文日', '主旨', '發文目的', '建議小項', '需記日期', '內容重點', '補足期限', '處理狀態', '確認案號', '確認階段', '確認小項', '確認日期', '契約基準連結', '處理時間', '備註', '對應契約基準', '機關文號'];
const GW_NT_SEED = '這一格由履約助手網頁的「設定期程通知」自動寫入，請不要手動修改。要改設定請到網頁操作。\n\n```json\n{"version":1,"updated":"","channels":{}}\n```';

// ---- 網頁 ----
function doGet() {
  const cfg = JSON.stringify(gwBoot_()).replace(/</g, '\\u003c').replace(/\//g, '\\/');   // 不留連續兩個斜線：Apps Script 送出網頁時會把它當註解砍掉
  const html = gwFillOrg_(GW_HTML).replace('/*__GW_CFG__*/', function () { return 'window.GW_CFG=' + cfg + ';'; });
  return HtmlService.createHtmlOutput(html).setTitle('履約助手國網版').addMetaTag('viewport', 'width=device-width, initial-scale=1')
    // 分頁圖示：維基共享資源 Noto Emoji 剪貼板（Google，Apache License 2.0）
    .setFaviconUrl('https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3e/Emoji_u1f4cb.svg/250px-Emoji_u1f4cb.svg.png');
}

// 把 GW_SETTINGS 的機關資料放進網頁。會弄壞網頁程式的符號一律拿掉
function gwFillOrg_(page) {
  [['__ORG__', 'orgName', '○○部', 1], ['__UNIT__', 'unitName', '○○司', 1], ['__ADDR__', 'orgAddress', '請填入機關地址'],
    ['__WHO__', 'contactName', '請填入聯絡人姓名'], ['__TEL__', 'contactTel', '請填入聯絡電話'], ['__MAIL__', 'contactMail', '請填入電子郵件'],
    ['__DOCWORD__', 'docWord', '○○字', 1], ['__HEAD__', 'headTitle', '首長　○○○']].forEach(function (x) {
    let v = String(GW_SETTINGS[x[1]] || '').replace(/[\\'"`<>${}\/\r\n]/g, '');
    if (x[3]) v = v.replace(/[()\[\]*+?|^.]/g, '');
    page = page.split(x[0]).join(v.trim() || x[2]);
  });
  return page;
}

function gwProps_() { return gwProps_.c || (gwProps_.c = PropertiesService.getScriptProperties().getProperties()); }
function gwProp_(k) { return gwProps_()[k] || ''; }
// 程式最上面 GW_SETTINGS 填的優先；沒填就用上次 gwInstall 記下的。貼整個網址也認得
function gwFolderId_(v) {
  const s = String(v || '').trim(), m = s.match(/folders\/([-\w]{10,})/) || s.match(/[?&]id=([-\w]{10,})/);
  return m ? m[1] : (/^[-\w]{10,}$/.test(s) ? s : '');
}
function gwSetting_(key, prop) { return gwFolderId_(GW_SETTINGS[key]) || gwProp_(prop); }
function gwSetProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, v); gwProps_()[k] = v; }

// 網頁開啟時需要知道的設定（不含任何金鑰）
function gwBoot_() {
  return { version: GW_VERSION, installed: !!gwProp_('gwSheetId'), root: !!gwRootId_(), exProc: gwProp_('gwExProcId'), exMine: gwProp_('gwExMineId'), api: GW_API };
}
function gwRootId_() { return /請貼上/.test(CONFIG.rootFolderId) ? '' : CONFIG.rootFolderId; }

function gwBook_() {
  if (gwBook_.c) return gwBook_.c;
  const id = gwProp_('gwSheetId');
  if (!id) throw new Error('還沒安裝：請公務帳號到 Apps Script 編輯器，函式選單選 gwInstall 執行一次。');
  try { return (gwBook_.c = SpreadsheetApp.openById(id)); }
  catch (e) { throw new Error('打不開試算表「' + GW_BOOK + '」（可能被刪除或移到垃圾桶）：' + e.message); }
}
function gwSheet_(tab) {
  const sh = gwBook_().getSheetByName(tab);
  if (!sh) throw new Error('試算表「' + GW_BOOK + '」裡找不到分頁「' + tab + '」，請執行 gwInstall 補建。');
  return sh;
}
function gwHead_(sh) { return sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0].map(function (s) { return String(s).trim(); }); }
function gwEnsure_(sh, rows, cols) {
  if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows());
  if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
}
// 找欄；沒有就在最右邊加一欄（整欄設成純文字）
function gwColIndex_(sh, head, name) {
  let j = head.indexOf(name);
  if (j >= 0) return j;
  j = head.length;
  gwEnsure_(sh, 1, j + 1);
  sh.getRange(1, j + 1, sh.getMaxRows(), 1).setNumberFormat('@');
  sh.getRange(1, j + 1).setValue(name).setFontWeight('bold');
  head.push(name);
  return j;
}
function gwNow_() { return Utilities.formatDate(new Date(), GW_TZ, 'yyyy-MM-dd HH:mm'); }
function gwNewId_() { return Utilities.getUuid().replace(/-/g, '').toLowerCase(); }
// 每一列的編號是 32 碼；網頁拿到的是「連結」（開啟就是那個分頁），編號藏在 rid= 後面
function gwId_(x) {
  const s = String(x == null ? '' : x), m = s.match(/rid=([0-9a-f]{32})/i) || s.replace(/-/g, '').match(/[0-9a-f]{32}/i);
  return m ? (m[1] || m[0]).toLowerCase() : '';
}
function gwUrl_(sh, id) { return 'https://docs.google.com/spreadsheets/d/' + gwBook_().getId() + '/edit?rid=' + id + '#gid=' + sh.getSheetId(); }
function gwIso_(v) {
  const s = String(v == null ? '' : v).trim();
  let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/^(\d{2,3})[\/.年](\d{1,2})[\/.月](\d{1,2})/);
  if (m) return (+m[1] + 1911) + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return '';
}
function gwLocked_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}

// ---- 網頁的資料動作（網頁沿用正式版的呼叫方式，這裡一一對到試算表與雲端硬碟）----
function gwCall(tool, json) {
  const a = JSON.parse(json || '{}');
  let out;
  switch (tool) {
    case 'notion-query-data-sources': out = gwQuery_(gwTabOf_(a.data && a.data.view_url)); break;
    case 'notion-update-page':
      out = gwLocked_(function () { return a.command === 'replace_content' ? gwSetText_(a.page_id, a.new_str) : gwUpdate_(a.page_id, a.properties || {}); });
      break;
    case 'notion-create-pages': out = gwLocked_(function () { return gwCreate_(gwTabOf_(a.parent && a.parent.data_source_id), a.pages || []); }); break;
    case 'notion-delete-pages': out = gwLocked_(function () { return gwDelete_(a.page_ids || []); }); break;
    case 'notion-fetch': out = { text: gwGetText_(a.id) }; break;
    case 'get_values': out = { values: gwValues_(a.range) }; break;
    case 'update_values': out = gwWrite_(a.range, a.values || []); break;
    case 'search_files': out = gwDriveList_(a); break;
    case 'read_file_content': out = { fileContent: gwDriveText_(a.fileId) }; break;
    default: throw new Error('國網版不支援這個動作：' + tool);
  }
  return JSON.stringify(out);
}
function gwTabOf_(s) {
  const tab = String(s || '').replace(/^gw:/, '');
  if (!GW_DB[tab]) throw new Error('不認得的資料表：' + s);
  return tab;
}

// 欄名 ↔ 網頁用的欄位名稱
function gwKeyOf_(h) {
  if (GW_DATE.indexOf(h) >= 0) return { k: 'date:' + h + ':start', date: true };
  for (let i = 0; i < GW_RANGE.length; i++) {
    if (h === GW_RANGE[i] + '起') return { k: 'date:' + GW_RANGE[i] + ':start', date: true };
    if (h === GW_RANGE[i] + '迄') return { k: 'date:' + GW_RANGE[i] + ':end', date: true };
  }
  return { k: h, rel: GW_REL.indexOf(h) >= 0, num: GW_NUM.indexOf(h) >= 0 };
}
function gwColOf_(k) {
  const m = String(k).match(/^date:(.+):(start|end|is_datetime)$/);
  if (!m) return { h: k, rel: GW_REL.indexOf(k) >= 0 };
  if (m[2] === 'is_datetime') return null;
  const range = GW_RANGE.indexOf(m[1]) >= 0;
  return { h: range ? m[1] + (m[2] === 'start' ? '起' : '迄') : (m[2] === 'start' ? m[1] : m[1] + '迄'), date: true };
}
function gwCell_(c, v) {
  if (v == null) return '';
  if (c.rel) {
    let a = v;
    if (typeof a === 'string') { try { a = JSON.parse(a); } catch (e) { a = [a]; } }
    if (!Array.isArray(a)) a = [a];
    return a.map(gwId_).filter(String).join(',');
  }
  if (c.date) return gwIso_(v) || String(v).slice(0, 10);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
function gwIsText_(h) { return /^內文\d*$/.test(h); }

// 承辦人直接在試算表新增或貼上的列：補上 ID；「所屬案件」填的是案件簡稱（或連結）就換成那個案件的 ID
const GW_IDS = /^[0-9a-f]{32}(,[0-9a-f]{32})*$/;
function gwTidy_() {
  const names = {};
  let changed = 0;
  Object.keys(GW_DB).forEach(function (tab) {
    const sh = gwSheet_(tab), v = sh.getDataRange().getDisplayValues(), head = (v[0] || []).map(function (s) { return String(s).trim(); });
    const iId = head.indexOf('ID'), iRel = head.indexOf('所屬案件'), iHelp = head.indexOf(GW_HELP), iName = head.indexOf('案件');
    if (iId < 0) return;
    for (let r = 1; r < v.length; r++) {
      const row = v[r];
      if (!row.some(function (x, j) { return j !== iId && x !== ''; })) continue;
      if (!row[iId]) { row[iId] = gwNewId_(); sh.getRange(r + 1, iId + 1).setNumberFormat('@').setValue(row[iId]); changed++; }
      if (tab === '委外案件' && iName >= 0 && row[iName]) names[row[iName].trim()] = row[iId];
      if (iRel >= 0 && row[iRel] && !GW_IDS.test(row[iRel])) {
        const typed = row[iRel].trim(), id = names[typed] || gwId_(typed);
        if (!id) continue;
        sh.getRange(r + 1, iRel + 1).setNumberFormat('@').setValue(id);
        if (iHelp >= 0 && !row[iHelp] && names[typed]) sh.getRange(r + 1, iHelp + 1).setNumberFormat('@').setValue(typed);
        changed++;
      }
    }
  });
  return changed;
}
/** 手動在試算表新增或貼上資料後執行：補 ID、把「所屬案件」的案件簡稱換成 ID（網頁讀取時也會自動做） */
function gwFillIds() { Logger.log('補好 ' + gwLocked_(gwTidy_) + ' 處'); }

// 讀一個主資料分頁的全部列
function gwQuery_(tab, tidied) {
  const sh = gwSheet_(tab), v = sh.getDataRange().getDisplayValues();
  const head = (v[0] || []).map(function (s) { return String(s).trim(); }), iId = head.indexOf('ID');
  if (iId < 0) throw new Error('分頁「' + tab + '」第一列找不到「ID」欄，欄名可能被改掉了。');
  if (!tidied) {
    const iRel = head.indexOf('所屬案件');
    const loose = v.slice(1).some(function (r) { return (!r[iId] && r.some(function (x) { return x !== ''; })) || (iRel >= 0 && r[iRel] && !GW_IDS.test(r[iRel])); });
    if (loose && gwLocked_(gwTidy_)) return gwQuery_(tab, true);
  }
  const keys = head.map(gwKeyOf_);
  const caseSh = gwSheet_('委外案件');
  let kids = null;
  if (tab === '委外案件') {
    kids = {};
    const bs = gwSheet_('契約基準'), bv = bs.getDataRange().getDisplayValues(), bh = (bv[0] || []).map(String), bi = bh.indexOf('ID'), bc = bh.indexOf('所屬案件');
    if (bi >= 0 && bc >= 0) bv.slice(1).forEach(function (r) { if (!r[bi]) return; String(r[bc]).split(',').forEach(function (c) { c = c.trim(); if (c) (kids[c] = kids[c] || []).push(gwUrl_(bs, r[bi])); }); });
  }
  const results = [];
  v.slice(1).forEach(function (r) {
    const id = String(r[iId]).trim();
    if (!id) return;
    const o = { id: id, url: gwUrl_(sh, id) };
    head.forEach(function (h, j) {
      const x = String(r[j] == null ? '' : r[j]);
      if (!h || j === iId || h === GW_HELP || gwIsText_(h) || x === '') return;
      const c = keys[j];
      if (c.date) { const d = gwIso_(x); if (d) o[c.k] = d; }
      else if (c.rel) o[c.k] = JSON.stringify(x.split(',').map(function (s) { return s.trim(); }).filter(String).map(function (s) { return gwUrl_(caseSh, s); }));
      else if (c.num) { const n = Number(x.replace(/[^\d.\-]/g, '')); if (isFinite(n)) o[c.k] = n; }
      else o[c.k] = x;
    });
    if (kids) o['契約基準'] = JSON.stringify(kids[id] || []);
    results.push(o);
  });
  return { results: results, has_more: false };
}

// 依編號找到那一列（三個主資料分頁都找）
function gwFind_(page) {
  const id = gwId_(page);
  if (!id) return null;
  const hits = gwBook_().createTextFinder(id).matchEntireCell(true).findAll();
  for (let i = 0; i < hits.length; i++) {
    const sh = hits[i].getSheet(), tab = sh.getName();
    if (!GW_DB[tab] || hits[i].getRow() < 2) continue;
    const head = gwHead_(sh);
    if (head[hits[i].getColumn() - 1] !== 'ID') continue;
    return { id: id, tab: tab, sh: sh, head: head, row: hits[i].getRow() };
  }
  return null;
}
function gwNeed_(page) {
  const f = gwFind_(page);
  if (!f) throw new Error('試算表裡找不到這一列（可能已被刪除），請按「重新整理」：' + String(page).slice(-40));
  return f;
}
function gwUpdate_(page, props) {
  const f = gwNeed_(page);
  Object.keys(props).forEach(function (k) {
    const c = gwColOf_(k);
    if (!c) return;
    const j = gwColIndex_(f.sh, f.head, c.h);
    f.sh.getRange(f.row, j + 1).setNumberFormat('@').setValue(gwCell_(c, props[k]));
  });
  return { ok: true, id: f.id, url: gwUrl_(f.sh, f.id) };
}
function gwCaseNames_() {
  const v = gwSheet_('委外案件').getDataRange().getDisplayValues(), h = (v[0] || []).map(String), i = h.indexOf('ID'), n = h.indexOf('案件'), m = {};
  if (i >= 0 && n >= 0) v.slice(1).forEach(function (r) { if (r[i]) m[r[i]] = r[n]; });
  return m;
}
function gwCreate_(tab, pages) {
  const sh = gwSheet_(tab), head = gwHead_(sh), out = [], rows = [];
  const names = head.indexOf(GW_HELP) >= 0 ? gwCaseNames_() : null;
  pages.forEach(function (p) {
    const id = gwNewId_(), row = [];
    const put = function (h, val) { row[gwColIndex_(sh, head, h)] = val; };
    put('ID', id);
    const props = (p && p.properties) || {};
    Object.keys(props).forEach(function (k) { const c = gwColOf_(k); if (c) put(c.h, gwCell_(c, props[k])); });
    if (names) { const cid = String(row[head.indexOf('所屬案件')] || '').split(',')[0]; if (names[cid]) put(GW_HELP, names[cid]); }
    if (p && p.content != null) gwChunks_(p.content).forEach(function (s, i) { put(i ? '內文' + (i + 1) : '內文', s); });
    rows.push(row);
    out.push({ id: id, url: gwUrl_(sh, id) });
  });
  if (!rows.length) return { pages: [] };
  const w = head.length, vals = rows.map(function (r) { const x = []; for (let j = 0; j < w; j++) x.push(r[j] == null ? '' : r[j]); return x; });
  const start = sh.getLastRow() + 1;
  gwEnsure_(sh, start + vals.length - 1, w);
  sh.getRange(start, 1, vals.length, w).setNumberFormat('@').setValues(vals);
  return { pages: out };
}
// 刪除＝搬到「垃圾桶」分頁（要救回來就把內容貼回原分頁）
function gwDelete_(ids) {
  const trash = gwBook_().getSheetByName(GW_TRASH_TAB) || gwMakeTab_(GW_TRASH_TAB, ['刪除時間', '分頁', 'ID', '內容']);
  const found = [];
  ids.forEach(function (x) { const f = gwFind_(x); if (f) found.push(f); });
  found.sort(function (a, b) { return a.tab === b.tab ? b.row - a.row : (a.tab < b.tab ? -1 : 1); });
  const now = gwNow_(), keep = [];
  found.forEach(function (f) {
    const vals = f.sh.getRange(f.row, 1, 1, f.head.length).getDisplayValues()[0], o = {};
    f.head.forEach(function (h, j) { if (h && vals[j] !== '') o[h] = vals[j]; });
    keep.push([now, f.tab, f.id, JSON.stringify(o).slice(0, GW_TEXT_MAX)]);
    f.sh.deleteRow(f.row);
  });
  if (keep.length) {
    const start = trash.getLastRow() + 1;
    gwEnsure_(trash, start + keep.length - 1, 4);
    trash.getRange(start, 1, keep.length, 4).setNumberFormat('@').setValues(keep);
  }
  return { deleted: keep.length };
}
// 內文：主資料每一列可以帶一段長文字（契約變更的條款與對照表等）；「設定」分頁放整包設定
function gwChunks_(text) {
  const s = String(text == null ? '' : text), out = [];
  for (let i = 0; i < s.length; i += GW_TEXT_MAX) out.push(s.slice(i, i + GW_TEXT_MAX));
  return out.length ? out : [''];
}
function gwSetRow_(key) {
  const sh = gwBook_().getSheetByName(GW_SET_TAB) || gwMakeTab_(GW_SET_TAB, ['項目', '內容', '更新時間']);
  const last = sh.getLastRow(), keys = last > 1 ? sh.getRange(2, 1, last - 1, 1).getDisplayValues().map(function (r) { return String(r[0]).trim(); }) : [];
  return { sh: sh, row: keys.indexOf(key) >= 0 ? keys.indexOf(key) + 2 : 0, last: last };
}
function gwGetText_(page) {
  const key = String(page || '');
  let text = '';
  if (!gwId_(key)) {
    const s = gwSetRow_(key);
    text = s.row ? s.sh.getRange(s.row, 2).getDisplayValue() : (key === GW_NT_KEY ? GW_NT_SEED : '');
  } else {
    const f = gwNeed_(key), vals = f.sh.getRange(f.row, 1, 1, f.head.length).getDisplayValues()[0];
    for (let i = 0; ; i++) { const j = f.head.indexOf(i ? '內文' + (i + 1) : '內文'); if (j < 0) break; text += vals[j]; }
  }
  // 內容以 { 或 [ 開頭時，網頁會把它當成資料拆開來讀，所以前面加一行說明
  return /^\s*[\[{]/.test(text) ? '內文：\n' + text : text;
}
function gwSetText_(page, text) {
  const key = String(page || '');
  if (!gwId_(key)) {
    const s = gwSetRow_(key), row = s.row || Math.max(s.last, 1) + 1;
    gwEnsure_(s.sh, row, 3);
    s.sh.getRange(row, 1, 1, 3).setNumberFormat('@').setValues([[key, String(text == null ? '' : text).slice(0, GW_TEXT_MAX), gwNow_()]]);
    return { ok: true };
  }
  const f = gwNeed_(key), parts = gwChunks_(text);
  parts.forEach(function (s, i) { f.sh.getRange(f.row, gwColIndex_(f.sh, f.head, i ? '內文' + (i + 1) : '內文') + 1).setNumberFormat('@').setValue(s); });
  for (let i = parts.length; ; i++) { const j = f.head.indexOf('內文' + (i + 1)); if (j < 0) break; f.sh.getRange(f.row, j + 1).setValue(''); }
  return { ok: true };
}

// ---- 交換資料用的分頁：照範圍讀、寫（範圍寫法同試算表，例如「調檔!A1:J」「通知設定!A1:B3」）----
function gwColNo_(s) { let n = 0; String(s).toUpperCase().split('').forEach(function (ch) { n = n * 26 + ch.charCodeAt(0) - 64; }); return n; }
function gwA1_(range) {
  const m = String(range).match(/^'?([^'!]+)'?!(.+)$/);
  if (!m) throw new Error('Unable to parse range: ' + range);
  const cell = function (s) {
    const x = String(s).trim().match(/^([A-Za-z]*)(\d*)$/);
    if (!x) throw new Error('Unable to parse range: ' + range);
    return { c: x[1] ? gwColNo_(x[1]) : 0, r: x[2] ? +x[2] : 0 };
  };
  const p = m[2].split(':'), a = cell(p[0]), b = p.length > 1 ? cell(p[1]) : a;
  return { tab: m[1], r1: a.r || 1, c1: a.c || 1, r2: b.r, c2: b.c };
}
function gwValues_(range) {
  const p = gwA1_(range), sh = gwBook_().getSheetByName(p.tab);
  if (!sh) throw new Error('Unable to parse range: ' + range + '（找不到分頁「' + p.tab + '」）');
  const lastR = sh.getLastRow(), lastC = sh.getLastColumn();
  const r2 = Math.min(p.r2 || lastR, lastR), c2 = Math.min(p.c2 || lastC, lastC);
  if (r2 < p.r1 || c2 < p.c1) return [];
  const v = sh.getRange(p.r1, p.c1, r2 - p.r1 + 1, c2 - p.c1 + 1).getDisplayValues();
  while (v.length && v[v.length - 1].every(function (x) { return x === ''; })) v.pop();
  return v;
}
function gwWrite_(range, values) {
  const p = gwA1_(range);
  const sh = gwBook_().getSheetByName(p.tab) || gwMakeTab_(p.tab, null);
  const rows = values.map(function (r) { return (Array.isArray(r) ? r : [r]).map(function (x) { return x == null ? '' : String(x); }); });
  const w = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
  if (!rows.length || !w) return { updatedRows: 0 };
  gwEnsure_(sh, p.r1 + rows.length - 1, p.c1 + w - 1);
  if (rows.every(function (r) { return r.length === w; })) sh.getRange(p.r1, p.c1, rows.length, w).setNumberFormat('@').setValues(rows);
  else rows.forEach(function (r, i) { if (r.length) sh.getRange(p.r1 + i, p.c1, 1, r.length).setNumberFormat('@').setValues([r]); });
  return { updatedRows: rows.length };
}
// 建分頁：整張設成純文字（民國日期、文號才不會被自動改掉），第一列是粗體欄名
function gwMakeTab_(name, head) {
  const ss = gwBook_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name, ss.getNumSheets());
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@');
  }
  if (head && head.length) {
    let cur = gwHead_(sh);
    if (cur.length === 1 && cur[0] === '') cur = [];
    head.forEach(function (h) { gwColIndex_(sh, cur, h); });
    sh.setFrozenRows(1);
  }
  return sh;
}

// ---- 雲端硬碟：列資料夾裡的檔案、讀檔案文字（擬稿讀公文範例用）----
function gwDriveList_(a) {
  const m = String(a.query || '').match(/parentId\s*=\s*'([^']+)'/);
  if (!m || !m[1]) return { files: [] };
  const it = DriveApp.getFolderById(m[1]).getFiles(), files = [];
  while (it.hasNext()) {
    const f = it.next();
    if (f.isTrashed()) continue;
    files.push({ id: f.getId(), title: f.getName(), name: f.getName(), mimeType: f.getMimeType(), modifiedTime: f.getLastUpdated().toISOString() });
  }
  return { files: files };
}
function gwDriveText_(id) {
  const f = DriveApp.getFileById(id), mt = f.getMimeType(), name = f.getName();
  if (mt === MimeType.GOOGLE_DOCS) return DocumentApp.openById(id).getBody().getText();
  if (mt === MimeType.GOOGLE_SHEETS) return gwBookText_(SpreadsheetApp.openById(id));
  if (/^text\//.test(mt) || /json$/.test(mt) || /\.(txt|md|json|csv)$/i.test(name)) return f.getBlob().getDataAsString('UTF-8');
  const sheet = /spreadsheet|excel/.test(mt) || /\.(xlsx|xls|ods)$/i.test(name);
  const doc = /wordprocessing|msword|opendocument\.text|rtf|pdf/.test(mt) || /\.(docx|doc|odt|rtf|pdf)$/i.test(name);
  if (!sheet && !doc) return '';
  // 轉成 Google 文件／試算表取文字，取完把暫存的複本丟垃圾桶（PDF 會做文字辨識）
  const tmp = Drive.Files.copy({ name: '履約助手讀檔暫存（可刪）', mimeType: sheet ? MimeType.GOOGLE_SHEETS : MimeType.GOOGLE_DOCS, parents: [DriveApp.getRootFolder().getId()] }, id, { supportsAllDrives: true });
  try { return sheet ? gwBookText_(SpreadsheetApp.openById(tmp.id)) : DocumentApp.openById(tmp.id).getBody().getText(); }
  finally { try { DriveApp.getFileById(tmp.id).setTrashed(true); } catch (e) { } }
}
function gwBookText_(ss) {
  return ss.getSheets().map(function (sh) {
    return '【' + sh.getName() + '】\n' + sh.getDataRange().getDisplayValues().map(function (r) { return r.join('\t').replace(/\t+$/, ''); }).filter(String).join('\n');
  }).join('\n\n');
}

// ---- 案件資料夾：新案解析後直接建在「委外案總資料夾」底下（不用下載、解壓縮、再上傳）----
function gwWalk_(root, path, cache) {
  if (cache[path]) return cache[path];
  const i = path.lastIndexOf('/'), parent = i < 0 ? { f: root, fresh: false } : gwWalk_(root, path.slice(0, i), cache), name = i < 0 ? path : path.slice(i + 1);
  let f = null, fresh = false;
  if (!parent.fresh) { const it = parent.f.getFoldersByName(name); if (it.hasNext()) f = it.next(); }
  if (!f) { f = parent.f.createFolder(name); fresh = true; }
  return (cache[path] = { f: f, fresh: fresh });
}
function gwMkTree(json) {
  const a = JSON.parse(json), rootId = gwRootId_();
  if (!rootId) return JSON.stringify({ ok: false, why: 'no_root' });
  const root = DriveApp.getFolderById(rootId), cache = {};
  let made = 0;
  (a.dirs || []).forEach(function (d) { d = String(d).replace(/^\/+|\/+$/g, ''); if (d && gwWalk_(root, d, cache).fresh) made++; });
  return JSON.stringify({ ok: true, made: made, rootName: root.getName() });
}
function gwPutFile(json) {
  const a = JSON.parse(json), rootId = gwRootId_();
  if (!rootId) throw new Error('還沒設定委外案總資料夾');
  const path = String(a.path).replace(/^\/+/, ''), i = path.lastIndexOf('/'), name = i < 0 ? path : path.slice(i + 1);
  const dir = i < 0 ? DriveApp.getFolderById(rootId) : gwWalk_(DriveApp.getFolderById(rootId), path.slice(0, i), {}).f;
  const old = dir.getFilesByName(name), isData = /\.(json|txt)$/i.test(name);
  if (old.hasNext()) {
    if (!isData) return JSON.stringify({ ok: true, skipped: true });   // 已經有同名檔案（例如契約文件）就不重放
    while (old.hasNext()) old.next().setTrashed(true);                  // 對照檔、說明檔、文件索引換成新的
  }
  const mime = /\.json$/i.test(name) ? 'application/json' : /\.txt$/i.test(name) ? 'text/plain' : /\.pdf$/i.test(name) ? 'application/pdf' : 'application/octet-stream';
  dir.createFile(Utilities.newBlob(Utilities.base64Decode(a.b64), mime, name));
  return JSON.stringify({ ok: true });
}

// ---- 國網 AI：瀏覽器連不到國網時，改由這裡代為呼叫。金鑰由網頁每次帶進來，不儲存、不寫進紀錄 ----
function gwModels(key) {
  const r = UrlFetchApp.fetch(GW_API + '/models', { headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode() + '：' + r.getContentText().slice(0, 300));
  return JSON.stringify((JSON.parse(r.getContentText()).data || []).map(function (m) { return m.id; }));
}
function gwChat(key, json) {
  const a = JSON.parse(json);
  const r = UrlFetchApp.fetch(GW_API + '/chat/completions', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify({ model: a.model, messages: a.messages, max_tokens: a.max_tokens, temperature: a.temperature }),
  });
  const body = r.getContentText();
  if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode() + '：' + body.slice(0, 300));
  const c = (JSON.parse(body).choices || [])[0] || {}, m = c.message || {};
  return JSON.stringify({ text: String(m.content || c.text || ''), finish_reason: c.finish_reason || '' });
}

// ---- 安裝：建立資料夾與試算表（只要做一次；重複執行不會重建，只會補上缺的）----
function gwInstall() {
  const P = function (k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; };
  const folder = function (key, parent, name) {
    let f = null;
    try { if (P(key)) { f = DriveApp.getFolderById(P(key)); if (f.isTrashed()) f = null; } } catch (e) { f = null; }
    if (!f) { f = parent.createFolder(name); gwSetProp_(key, f.getId()); }
    return f;
  };
  const home = folder('gwHomeFolderId', DriveApp.getRootFolder(), GW_HOME);
  const pick = function (key, prop, label) {
    const id = gwFolderId_(GW_SETTINGS[key]);
    if (!id) { if (String(GW_SETTINGS[key] || '').trim()) throw new Error('GW_SETTINGS.' + key + ' 看不懂，請貼資料夾 ID 或資料夾網址。'); return null; }
    let f;
    try { f = DriveApp.getFolderById(id); f.getName(); } catch (e) { throw new Error('打不開 GW_SETTINGS.' + key + ' 指定的' + label + '，請確認 ID 正確、公務帳號開得了：' + e.message); }
    if (P(prop) !== id) gwSetProp_(prop, id);
    return f;
  };
  const root = pick('rootFolderId', 'gwRootFolderId', '委外案總資料夾') || folder('gwRootFolderId', home, '委外案總資料夾（國網版）');
  const tplRoot = pick('templateRootId', 'gwTemplateRootId', '採購單位例稿資料夾');
  const exHome = folder('gwExHomeId', home, '公文範本');
  const exProc = folder('gwExProcId', exHome, '01_採購單位');
  const exMine = folder('gwExMineId', exHome, '02_履約助手公文範例');

  let ss = null;
  try { if (P('gwSheetId')) { ss = SpreadsheetApp.openById(P('gwSheetId')); if (DriveApp.getFileById(ss.getId()).isTrashed()) ss = null; } } catch (e) { ss = null; }
  if (!ss) {
    ss = SpreadsheetApp.create(GW_BOOK);
    gwSetProp_('gwSheetId', ss.getId());
    try { DriveApp.getFileById(ss.getId()).moveTo(home); } catch (e) { }
  }
  gwBook_.c = ss;
  // 這次執行就要用到新的位置（平常是程式啟動時從設定讀）
  CONFIG.rootFolderId = root.getId();
  if (tplRoot) CONFIG.templateRootId = tplRoot.getId();
  CONFIG.bridgeSheetId = ss.getId(); CONFIG.exampleProcFolderId = exProc.getId(); CONFIG.exampleMineFolderId = exMine.getId();

  Object.keys(GW_DB).forEach(function (tab) { gwMakeTab_(tab, GW_DB[tab]); });
  const first = ss.getSheets()[0];
  if (ss.getNumSheets() > 1 && !GW_DB[first.getName()] && first.getLastRow() === 0 && /^(工作表|Sheet)\s*1$/i.test(first.getName())) ss.deleteSheet(first);
  gwMakeTab_(GW_SET_TAB, ['項目', '內容', '更新時間']);
  if (!gwSetRow_(GW_NT_KEY).row) gwSetText_(GW_NT_KEY, GW_NT_SEED);
  gwMakeTab_(CONFIG.bridgeTab, GW_SYNC_HEAD);
  gwMakeTab_(ATT_TAB, ATT_HEAD); gwMakeTab_(OWN_TAB, OWN_HEAD); gwMakeTab_(FORM_TAB, FORM_HEAD);
  gwMakeTab_(CONFIG.templateTab, TPL_HEAD);
  gwMakeTab_(EX_TAB, EX_HEAD.concat(['階段', '例稿檔名']));
  gwMakeTab_('例稿索引', ['檔案ID', '檔名', '資料夾', '修改時間', '文別', '情境', '附件', '全文', '主文', '索引時間', '種類', '階段']);
  gwMakeTab_('承辦人交代', ['交代', '更新時間']);
  gwMakeTab_(ARC_TAB, ARC_HEAD);
  gwMakeTab_('期程通知', ['契約基準ID', '案件', '項目', '類型', '基準日', '日期種類', 'Email通知日', '行事曆通知日', '資料連結', '網頁更新時間']);
  gwMakeTab_('通知設定', ['項目', '值']);
  gwMakeTab_('通知紀錄', ['通知時間', '契約基準ID', '方式', '案件', '項目', '基準日', '結果']);
  gwMakeTab_(GW_TRASH_TAB, ['刪除時間', '分頁', 'ID', '內容']);
  SpreadsheetApp.flush();

  const L = ['✔ 資料夾「' + GW_HOME + '」：' + home.getUrl(),
    '✔ 試算表「' + GW_BOOK + '」：' + ss.getUrl(),
    '✔ 委外案總資料夾「' + root.getName() + '」：' + root.getUrl(),
    '✔ 公文範例資料夾：' + exHome.getUrl()];
  // 自動流程（進度對帳、存成例稿）要用的暫存資料夾與試算表，一起建好
  if (tplRoot) L.push('✔ 採購單位例稿資料夾「' + tplRoot.getName() + '」已記下（要啟用例稿同步再執行 templateSetup）');
  [['進度對帳', setup], ['存成例稿', exampleSetup]].forEach(function (x) {
    try { x[1](); L.push('✔ ' + x[0] + '的暫存資料夾與試算表已建立（網址見上面的紀錄）'); }
    catch (e) { L.push('⚠ ' + x[0] + '還沒設定好：' + e.message + '（網頁可以先用；「服務」加入 Drive API 後再執行一次 gwInstall）'); }
  });
  L.push('', '下一步：右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」→ 執行身分「我」、誰可以存取「只有我自己」→ 部署，打開網址就是履約助手國網版。');
  Logger.log(L.join('\n'));
}

/** 隨時檢查：資料放在哪裡、各分頁幾列 */
function gwCheck() {
  const ss = gwBook_(), L = ['試算表：' + ss.getUrl()];
  ss.getSheets().forEach(function (sh) { L.push('  ' + sh.getName() + '：' + Math.max(0, sh.getLastRow() - 1) + ' 列'); });
  const from = function (key) { return gwFolderId_(GW_SETTINGS[key]) ? '（程式最上面填的）' : '（上次 gwInstall 記下的）'; };
  L.push('委外案總資料夾：' + (gwRootId_() ? DriveApp.getFolderById(gwRootId_()).getName() + ' ' + DriveApp.getFolderById(gwRootId_()).getUrl() + from('rootFolderId') : '（還沒設定）'));
  L.push('採購單位例稿資料夾：' + (/請貼上/.test(CONFIG.templateRootId) ? '（還沒填，例稿同步不會啟動）' : CONFIG.templateRootId + from('templateRootId')));
  L.push('自動流程：' + (ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }).join('、') || '還沒啟動（執行 installTrigger 開始每 10 分鐘自動執行）'));
  Logger.log(L.join('\n'));
}


// ======================== 二、自動流程（由正式版「履約公文送件.gs」v4.5 產生）========================
// 和正式版相同，只差資料位置：委外案總資料夾、公文範例資料夾、試算表都用 gwInstall 在公務帳號建立的那一份。
// 要啟用進度對帳，照 AI部署指引.md 第 4 節到 Workspace Studio 建流程後執行 installTrigger。

/**
 * 履約公文送件程式 v4.5（裝在「公務帳號」的 Apps Script）
 *
 * 整條路：
 *   新案解析下載的案件資料夾（含「履約助手資料夾對照.json」）放進委外案總資料夾
 *   → 本程式每 10 分鐘：
 *       1. 登記：找到新的對照檔，照路徑找出每個資料夾，記下「資料夾 ID ↔ 契約基準」
 *       2. 掃描：用雲端硬碟「變動清單」只看上次以來新增的檔案，符合門檻的記進送件紀錄（狀態「待送」）
 *       3. 送件：把「待送」的檔案複製一份到暫存資料夾，複本檔名帶原檔 ID 與位置
 *   → Workspace Studio 監看暫存資料夾，請 Gemini 判讀，結果寫進「判讀結果」試算表（只有自己能存取）
 *   → 本程式下一輪：
 *       4. 對帳：把判讀結果搬到國網版試算表「履約紀錄專用」（履約助手網頁讀這裡），複本移到垃圾桶，
 *          太久沒有結果的標「失敗」
 *
 * 使用順序（編輯器上方函式選單選好再按「執行」）：
 *   setup           第一次：建立暫存資料夾與兩份試算表、記下變動清單起點（只要做一次）
 *   checkSetup      隨時檢查設定與目前狀態
 *   run             手動跑一輪（測試用；裝好自動執行後就不用手動）
 *   installTrigger  開始每 10 分鐘自動執行
 *   其他：stopTrigger 停止自動執行；registerNow 立刻登記新案；resendFile / resendFailed 重送；
 *         resetStartPoint 大量搬入舊資料後執行（現有檔案標「已存在」、起點設成現在）
 *   契約變更：尚未支援（對照檔登記過一次就不再重讀），之後另行設計
 *
 * v3 新增：採購單位例稿同步（併在同一個每 10 分鐘的 run 裡，例稿資料夾每 24 小時掃一次；說明見「5. 採購單位例稿同步」）
 *   templateSetup         第一次：填好 templateRootId 後執行，建立例稿暫存資料夾、例稿解析結果試算表、國網版試算表「例稿」分頁
 *   templateInventory     盤點：列出會抓到的例稿與需要的 Studio 次數（不寫入、不送出）
 *   templateScanNow       立刻掃描並送出／對帳（第一次執行＝建立基準）
 *   resendTemplateFailed  把解析失敗的例稿重送
 *
 * v3.1 新增：結案封存（併在同一個 run 裡，每輪最先處理；說明見「6. 結案封存」）
 *   履約助手網頁「結案封存」在國網版試算表「結案封存」分頁寫一列申請 → 本程式刪掉這個案件在
 *   「履約紀錄專用」「通知紀錄」、送件紀錄、資料夾登記、判讀結果裡的列，並且不再監看這個案件的資料夾。
 *   申請列保留當紀錄（狀態「已完成」）。案件資料夾與裡面的檔案一律不動。
 *   archiveNow            立刻處理待處理的結案封存申請（不想等 10 分鐘時用）
 *
 * v3.2 新增（說明見「7. 書表與附件製作」）：
 *   - 判讀多抽一欄「機關文號」（機關公文系統的 10 位數文號），寫進國網版試算表「履約紀錄專用」的「機關文號」欄
 *   - 例稿資料夾裡的書表（.docx／.xlsx，例如契約變更自主檢核表、廠商完成履約事項檢核表）跟例稿一起每天掃描，
 *     抽出表格結構寫進國網版試算表「書表」分頁（不用 Studio 額度）；採購單位換新版就自動重抽
 *   - 履約助手網頁擬簽主驗時在「調檔」分頁寫一張調檔單 → 本程式依單：填書表、截取 RFP 頁面、合併佐證公文，
 *     產出附件放進案件資料夾（每 10 分鐘處理一次）
 *   formScanNow   立刻掃描書表（不想等 24 小時時用）
 *   attachNow     立刻處理待處理的調檔單
 *
 * v3.3 新增（辦驗收：驗收會議）：
 *   - 調檔單多兩種動作：「簽到表」（依網頁給的標題、日期、地點、出席單位做驗收會議簽到表）、
 *     「前次附件」（從同一案件最近一次已完成的簽主驗調檔單輸出資料夾，複製指定的附件，例如附件1、附件5 當驗收紀錄的附件）
 *   - 附件可以指定檔名（「檔名」欄，例如「驗收紀錄(草稿)」）；填表可以產出空白書表（委託代理授權書只填案名）
 *   - 本程式自己建的「…附件_yyyMMdd_HHmm」資料夾裡的檔案不再送 AI 判讀（避免佔 Studio 額度、跑進進度對帳）
 * v3.3.1：填完的書表清掉範本的黃底；「前次附件」先用輸出路徑資料夾裡承辦人放的蓋章掃描檔（檔名「附件1-…契約變更…」等）
 * v3.4 新增（退保固保證金，網頁 v50）：調檔單用途「退保固金」，輸出在 00_契約與保證金/保固保證金，多兩種動作：
 *   「粘存單」（複製案件資料夾裡最近一份可編輯的粘存單，改所屬年度、用途說明、金額，受款人與帳號沿用）、
 *   「來文附件」（保固金收據：來文同資料夾檔名有「收據」的檔，沒有就取來文第 2 頁以後）
 * v3.5 新增（進度對帳的收受簽／審查意見簽／存查簽，網頁 v51）：調檔單多一種動作「交付文件」：
 *   從廠商來文所在的資料夾，依附件名稱挑出廠商交付的檔案，原樣複製成「附件N-名稱」；輸出在來文所在的資料夾底下
 * v4 新增（擬稿改成以範例為主，網頁 v60；說明見「8. 公文範例」）：
 *   - 採購單位的例稿與空白書表照原檔名複製到個人雲端硬碟「01_採購單位」（例稿每天掃描時一起做）
 *   - 「存成例稿」：網頁申請 → Studio「例稿去個資」去個資 → 規則再掃一次 → Word 存進「02_履約助手公文範例」
 *   - 調檔單多一種動作「新製作」：網頁 AI 寫好內容的文件（例如審查意見表）做成 Word＋PDF
 *   exampleSetup    第一次：建立例稿去個資暫存資料夾與結果試算表、檢查兩個範例資料夾寫得進去
 *   procMirrorNow   立刻把採購單位的例稿與書表複製到 01_採購單位
 *   exampleNow      立刻處理「存成例稿」
 * v4.4（網頁 v75.4）：粘存單的受款人、金融機構、帳號改用網頁案件設定的匯款資訊；沒設定才沿用上一期粘存單
 * v4.1 新增（網頁 v70）：承辦人自己補的附件
 *   調檔單裡要「自己附」或沒做出來的附件，承辦人做好後放進那張調檔單的輸出資料夾（「…附件_yyyMMdd_HHmm」），
 *   檔名以「附件N-」開頭（後面隨意，例如「附件3-議價紀錄.pdf」；簽稿併陳時函的附件是「函附件N-」）。本程式每輪看最近 120 天已完成的調檔單，
 *   把這些檔依調檔單上的附件名稱（例如「決標紀錄」）登記在國網版試算表「自己補的附件」分頁；
 *   網頁擬稿時把它列給 AI，之後要附同一種文件就直接用這個檔。
 *   ownAttNow       立刻登記（不想等 10 分鐘時用）
 * v4.5：只有檔名以民國七碼日期開頭的 PDF（例如「1151202○○公司函送第1期第1次交付文件.pdf」）才送判讀，
 *   其他檔案（報告本體、email 列印等）不送、不佔 Studio 額度（CONFIG.datePrefixOnly，改成 false 就恢復舊規則）
 */

// ======================== 請在公務電腦上填這裡 ========================
const CONFIG = {
  // 委外案總資料夾（所有委外案的案件資料夾都放在它底下）
  // 在雲端硬碟打開這個資料夾，網址 https://drive.google.com/drive/folders/XXXXXXXX
  // 把 folders/ 後面那串貼在下面引號裡，取代中文字
  rootFolderId: gwSetting_('rootFolderId', 'gwRootFolderId') || '請貼上：委外案總資料夾的ID',   // 不要改這裡：要指定資料夾請填程式最上面的 GW_SETTINGS

  // ---- 以下通常不用改 ----
  extensions: ['pdf'],              // 要送判讀的副檔名（小寫）；要收 Word 就改成 ['pdf', 'docx', 'odt']
  datePrefixOnly: true,             // 只送檔名以民國七碼日期開頭的檔（例如 1151202…pdf）
  excludeWords: ['附件'],            // 檔名含這些字就不送
  excludePathWords: ['契約文件'],     // 所在資料夾路徑含這些字就不送（契約文件不是進度公文）
  maxSizeMB: 30,                    // 超過這個大小不送
  maxSendPerRun: 15,                // 每輪最多送幾份（其餘留到下一輪）
  monthlyBudget: 400,               // Workspace Studio 每月執行次數上限（一份檔案算一次）
  warnAt: 350,                      // 本月送到第幾份時寄信提醒自己
  failAfterMinutes: 60,             // 送出後超過幾分鐘還沒有判讀結果就標「失敗」
  bridgeSheetId: gwProp_('gwSheetId'),   // 試算表「履約助手國網版資料」（gwInstall 建立）
  bridgeTab: '履約紀錄專用',
  maxSeconds: 300,                  // 每輪最多跑幾秒（Apps Script 上限 360 秒）

  // ---- 採購單位例稿同步（v3 新增）----
  // 採購單位公開的例稿資料夾（最上層）。用公務帳號在雲端硬碟打開，把網址 folders/ 後面那串貼在下面
  templateRootId: gwSetting_('templateRootId', 'gwTemplateRootId') || '請貼上：採購單位例稿資料夾的ID',   // 不要改這裡：請填程式最上面的 GW_SETTINGS
  // 哪些 .docx 算公文例稿（其他書表範例不處理）：檔名含 templateWords，或檔名（去掉副檔名與結尾括號）以 templateEndWords 結尾
  // 例如「01_書面驗收簽.docx」「04_驗收紀錄結果簽.docx」「付款函稿.docx」都算；「驗收紀錄表.docx」不算
  templateWords: ['簽稿', '函稿', '公文稿'],
  templateEndWords: ['簽稿併陳', '便簽', '書函', '簽呈', '簽', '函'],

  // ---- 公文範例（v4 新增）：承辦人個人雲端硬碟「公文範本」底下的兩個資料夾，已共用給公務帳號（可編輯）----
  exampleProcFolderId: gwProp_('gwExProcId'),   // 01_採購單位（gwInstall 建立）
  exampleMineFolderId: gwProp_('gwExMineId'),   // 02_履約助手公文範例（gwInstall 建立）
  templateTab: '例稿',              // 國網版試算表裡放例稿骨架的分頁（templateSetup 會自動建立）
  templateScanHours: 24,            // 多久掃描一次例稿資料夾（例稿很少變，一天一次就夠）
  templateMaxPerRun: 10,            // 每輪最多送幾份例稿給 Studio（第一次建立基準時會分好幾輪送）
};
// ====================================================================

const MAP_FILE = '履約助手資料夾對照.json';
const SEP = '｜';
const ROOT_PATH = '（案件資料夾本身）';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const TZ = 'Asia/Taipei';
const PROPS = PropertiesService.getScriptProperties();
const TRIGGER_FUNCTION = 'run';

const LOG_HEAD = ['記錄時間', '原檔ID', '原檔名', '案件', '資料夾路徑', '對應契約基準', '複本ID', '狀態', '送出時間', '完成時間', '備註'];
const REG_HEAD = ['對照檔ID', '案件資料夾ID', '案件', '案件連結', '路徑', '資料夾ID', '契約基準', '登記時間'];
const STUDIO_HEAD = ['複本檔名', '是否相關', '判斷理由', '文別', '案名', '案號', '來文機關', '發文字號', '發文日', '主旨', '發文目的', '建議小項', '需記日期', '內容重點', '補足期限', '機關文號', '同步時間'];
const BRIDGE_EXTRA = '對應契約基準';
// v3.2：機關公文系統的 10 位數文號（簽的公文文號、來文的收文號），檢核表的「交付文號」「查驗文號」要用
const AGENCY_NO = '機關文號';
// 例稿：國網版試算表「例稿」分頁的欄位（「知悉」「知悉時間」由履約助手網頁回寫，其他由本程式寫）
const TPL_HEAD = ['例稿鍵', '階段路徑', '檔名', '檔案ID', '上傳時間', '偵測時間', '狀態', '解析', '基準', '骨架', '文別', '用途', '附件', '注意事項', '例稿全文', '複本ID', '送出時間', '完成時間', '備註', '知悉', '知悉時間'];
const TPL_STUDIO_HEAD = ['複本檔名', '文別', '用途', '骨架', '附件', '注意事項', '同步時間'];
const TPL_PREFIX = '例稿';
const TPL_TOP = '（最上層）';
const TPL_MAX_TEXT = 45000;          // 試算表一格最多 5 萬字，全文超過就截斷

// ============================== 使用者執行的函式 ==============================

/** 第一次設定：建立暫存資料夾、送件紀錄試算表、判讀結果試算表，記下變動清單起點 */
function setup() {
  const root = getRoot_();
  Logger.log('✔ 委外案總資料夾：' + root.getName());

  let staging = propFolder_('stagingFolderId');
  if (!staging) {
    staging = DriveApp.getRootFolder().createFolder('履約公文AI判讀暫存（Studio 監看，請勿手動放檔）');
    PROPS.setProperty('stagingFolderId', staging.getId());
  }
  Logger.log('✔ 暫存資料夾：' + staging.getName() + '\n   ' + staging.getUrl());

  let log = propSheet_('logSheetId');
  if (!log) {
    log = SpreadsheetApp.create('履約公文送件紀錄（Apps Script 用）');
    const s1 = log.getSheets()[0]; s1.setName('送件紀錄'); writeHead_(s1, LOG_HEAD);
    writeHead_(log.insertSheet('資料夾登記'), REG_HEAD);
    PROPS.setProperty('logSheetId', log.getId());
  }
  Logger.log('✔ 送件紀錄試算表：' + log.getUrl());

  let studio = propSheet_('studioSheetId');
  if (!studio) {
    studio = SpreadsheetApp.create('履約公文判讀結果（Studio 寫入，請勿分享）');
    const s = studio.getSheets()[0]; s.setName('判讀結果'); writeHead_(s, STUDIO_HEAD);
    s.getRange(1, 1, s.getMaxRows(), STUDIO_HEAD.length).setNumberFormat('@');
    PROPS.setProperty('studioSheetId', studio.getId());
  }
  Logger.log('✔ 判讀結果試算表：' + studio.getUrl() + '\n   ⚠ 這份不要分享給任何人，分享了 Studio 就寫不進去。');

  const bridge = getBridge_();
  const head = bridge.getRange(1, 1, 1, bridge.getLastColumn()).getValues()[0].map(String);
  if (head.indexOf('檔案ID') < 0) throw new Error('國網版試算表「' + CONFIG.bridgeTab + '」第一列找不到「檔案ID」欄，請確認分頁沒有被改掉。');
  if (head.indexOf(BRIDGE_EXTRA) < 0) {
    bridge.getRange(1, head.filter(String).length + 1).setValue(BRIDGE_EXTRA);
    Logger.log('✔ 國網版試算表加上「' + BRIDGE_EXTRA + '」欄');
  }
  Logger.log('✔ 國網版試算表可寫入');

  if (!PROPS.getProperty('pageToken')) {
    PROPS.setProperty('pageToken', startToken_());
    Logger.log('✔ 已記下變動清單起點：從現在起新增的檔案才會處理');
  }
  Logger.log('\n下一步：照 AI部署指引.md 第 4.1 節到 Workspace Studio 建立流程（監看上面的暫存資料夾、寫入上面的判讀結果試算表）。');
}

/** 檢查設定與目前狀態 */
function checkSetup() {
  const root = getRoot_();
  Logger.log('委外案總資料夾：' + root.getName());
  const staging = propFolder_('stagingFolderId'), log = propSheet_('logSheetId'), studio = propSheet_('studioSheetId');
  if (!staging || !log || !studio) { Logger.log('→ 還沒執行 setup'); return; }
  Logger.log('暫存資料夾：' + staging.getUrl() + '（目前 ' + countFiles_(staging) + ' 個檔案）');
  Logger.log('送件紀錄：' + log.getUrl());
  Logger.log('判讀結果：' + studio.getUrl() + (isShared_(studio.getId()) ? '\n⚠ 判讀結果試算表被分享了，Studio 會寫入失敗，請取消分享。' : ''));

  const reg = log.getSheetByName('資料夾登記').getDataRange().getValues().slice(1);
  const cases = {};
  reg.forEach(function (r) { const c = cases[r[2]] || (cases[r[2]] = { ok: 0, miss: [] }); if (r[5]) c.ok++; else c.miss.push(r[4]); });
  Logger.log('已登記案件 ' + Object.keys(cases).length + ' 件：');
  Object.keys(cases).forEach(function (k) {
    Logger.log('  ' + k + '：' + cases[k].ok + ' 個資料夾' + (cases[k].miss.length ? '，找不到 ' + cases[k].miss.length + ' 個：' + cases[k].miss.join('、') : ''));
  });

  const rows = log.getSheetByName('送件紀錄').getDataRange().getValues().slice(1), cnt = {};
  rows.forEach(function (r) { cnt[r[7]] = (cnt[r[7]] || 0) + 1; });
  Logger.log('送件紀錄狀態：' + (Object.keys(cnt).map(function (k) { return k + ' ' + cnt[k]; }).join('、') || '（還沒有）'));
  Logger.log('本月已送 Studio：' + monthCount_() + ' / ' + CONFIG.monthlyBudget);
  const t = ScriptApp.getProjectTriggers().filter(function (x) { return x.getHandlerFunction() === TRIGGER_FUNCTION; });
  Logger.log(t.length ? '✔ 自動執行已開啟' : '→ 自動執行尚未開啟（最後一步執行 installTrigger）');
  templateStatus_();
}

/** 跑一輪：登記 → 掃描 → 送件 → 對帳 */
async function run() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { Logger.log('上一輪還在跑，這輪跳過'); return; }
  try {
    const ctx = loadCtx_();
    archiveTick_(ctx);
    registerNew_(ctx);
    retryMissing_(ctx);
    scanChanges_(ctx);
    sendQueue_(ctx);
    reconcile_(ctx);
    markFailed_(ctx);
    templateTick_(ctx, false);
    exampleTick_(ctx);
    await attachTick_(ctx);
    ownAttTick_(ctx);
    const cnt = {};
    ctx.logData.forEach(function (r) { cnt[r[7]] = (cnt[r[7]] || 0) + 1; });
    Logger.log('送件紀錄狀態：' + (Object.keys(cnt).map(function (k) { return k + ' ' + cnt[k]; }).join('、') || '（還沒有任何檔案）'));
  } finally {
    lock.releaseLock();
  }
}

/** 立刻登記新放進來的案件資料夾（不想等 10 分鐘時用） */
function registerNow() {
  const ctx = loadCtx_();
  registerNew_(ctx);
  retryMissing_(ctx);
}

/** 大量上傳舊資料後執行：登記新案件（現有檔案標「已存在」），再把變動清單起點設成現在，之前的變動全部不看 */
function resetStartPoint() {
  const ctx = loadCtx_();
  registerNew_(ctx);
  retryMissing_(ctx);
  // 已經登記過的案件，登記後才搬進來的舊檔也補標「已存在」，以後改名也不會被當成新公文
  const roots = {};
  ctx.regSheet.getDataRange().getValues().slice(1).forEach(function (r) { if (r[1]) roots[r[1]] = r[2]; });
  Object.keys(roots).forEach(function (id) {
    const n = markExisting_(ctx, id);
    if (n) Logger.log('✔ 「' + roots[id] + '」補標 ' + n + ' 份舊檔為「已存在」');
  });
  PROPS.setProperty('pageToken', startToken_());
  Logger.log('✔ 已重設變動清單起點：從現在起新增的檔案才會送判讀');
}

/** 開始每 10 分鐘自動執行 */
function installTrigger() {
  stopTrigger();
  ScriptApp.newTrigger(TRIGGER_FUNCTION).timeBased().everyMinutes(10).create();
  Logger.log('✔ 已開啟：每 10 分鐘執行一次 run');
}

/** 停止自動執行 */
function stopTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === TRIGGER_FUNCTION) ScriptApp.deleteTrigger(t); });
  Logger.log('已停止自動執行');
}

/** 讓某份原檔重送一次：把下面的 ID 換成原檔的檔案 ID 再執行 */
function resendFile() {
  const fileId = '請貼上：要重送的原檔ID';
  const ctx = loadCtx_();
  const r = ctx.logRow[fileId];
  if (!r) { Logger.log('送件紀錄裡沒有這個檔案'); return; }
  requeue_(ctx, r);
  Logger.log('已改回「待送」，下一輪會重新送出');
}

/** 把所有「失敗」的改回「待送」 */
function resendFailed() {
  const ctx = loadCtx_();
  let n = 0;
  ctx.logData.forEach(function (row, i) { if (row[7] === '失敗') { requeue_(ctx, i + 2); n++; } });
  Logger.log('已把 ' + n + ' 份失敗的改回「待送」');
}

/**
 * v3.2：已經在案件資料夾裡、當初標成「已存在」的舊公文，挑幾份重新跑進度對帳。
 * 把下面的 ID 換成要重跑的「檔案 ID」或「資料夾 ID」（資料夾會連同子資料夾裡所有 PDF 一起送），可以放好幾個，再執行。
 * 檔案不用刪掉再放回去。每份會用掉 1 次 Studio 額度；下一輪（10 分鐘內）送出，判讀完出現在網頁「進度對帳」。
 */
function resendExisting() {
  const ids = ['請貼上：檔案ID或資料夾ID'];
  const ctx = loadCtx_();
  const bridge = getBridge_(), bh = bridge.getRange(1, 1, 1, bridge.getLastColumn()).getValues()[0].map(String), iId = bh.indexOf('檔案ID');
  const inBridge = {};
  if (iId >= 0 && bridge.getLastRow() > 1) bridge.getRange(2, iId + 1, bridge.getLastRow() - 1, 1).getValues().forEach(function (v) { if (v[0]) inBridge[v[0]] = true; });
  const files = [];
  ids.filter(function (x) { return !/請貼上/.test(x); }).forEach(function (id) {
    let f;
    try { f = Drive.Files.get(id, { fields: 'id,name,mimeType,parents,size,trashed', supportsAllDrives: true }); }
    catch (e) { Logger.log('⚠ 打不開 ' + id + '：' + e.message); return; }
    if (f.mimeType === FOLDER_MIME) {
      const walk = function (fid, depth) {
        if (depth > 8) return;
        driveList_("'" + fid + "' in parents and trashed = false", 'files(id,name,mimeType,parents,size)').forEach(function (x) {
          if (x.mimeType === FOLDER_MIME) walk(x.id, depth + 1); else files.push(x);
        });
      };
      walk(f.id, 0);
    } else if (!f.trashed) files.push(f);
  });
  let n = 0;
  const skip = [], add = [];
  files.forEach(function (f) {
    if (!isCandidate_(f)) return;
    if (inBridge[f.id]) { skip.push(f.name + '（國網版試算表已經有這份，要重跑請先刪掉橋接表那一列）'); return; }
    const hit = f.parents && f.parents.length ? findCase_(ctx, f.parents[0]) : null;
    if (!hit) { skip.push(f.name + '（不在已登記的案件資料夾裡）'); return; }
    const path = hit.path + (hit.sub ? '/' + hit.sub : ''), cand = hit.rows.map(function (x) { return x['項目'] + ' ' + x.notion; }).join('\n');
    const r = ctx.logRow[f.id];
    if (r > 0) {
      const row = ctx.logData[r - 2];
      if (row[7] === '待送' || row[7] === '已送出') { skip.push(f.name + '（已經在排隊）'); return; }
      if (row[6]) { try { DriveApp.getFileById(row[6]).setTrashed(true); } catch (e) { } }
      setLog_(ctx, r, { 3: f.name, 4: hit.caseName, 5: path, 6: cand, 7: '', 8: '待送', 9: '', 10: '', 11: '手動重跑對帳' });
    } else {
      add.push([nowStr_(), f.id, f.name, hit.caseName, path, cand, '', '待送', '', '', '手動重跑對帳']);
      ctx.logRow[f.id] = -1;
    }
    n++;
  });
  if (add.length) appendLog_(ctx, add);
  Logger.log('已排入重跑 ' + n + ' 份，下一輪（10 分鐘內）送判讀；本月 Studio 已用 ' + monthCount_() + ' / ' + CONFIG.monthlyBudget);
  if (skip.length) Logger.log('沒有排入的：\n  ' + skip.join('\n  '));
}

// ============================== 1. 登記 ==============================

function registerNew_(ctx) {
  const files = driveList_("name = '" + MAP_FILE + "' and trashed = false", 'files(id,parents)');
  files.forEach(function (f) {
    if (ctx.regJson[f.id] || ctx.archived[f.id] || !f.parents || !f.parents.length) return; // 已結案封存的案件不再登記
    const caseRoot = f.parents[0];
    if (!underRoot_(ctx, caseRoot)) return;
    let map;
    try { map = JSON.parse(DriveApp.getFileById(f.id).getBlob().getDataAsString('UTF-8')); }
    catch (e) { Logger.log('⚠ 對照檔讀不懂，略過：' + f.id + ' ' + e); return; }
    const now = nowStr_(), rows = [[f.id, caseRoot, map['案件'] || '', map['案件連結'] || '', ROOT_PATH, caseRoot, '[]', now]];
    let miss = 0;
    (map['資料夾'] || []).forEach(function (d) {
      const id = resolvePath_(ctx, caseRoot, d['路徑']);
      if (!id) miss++;
      rows.push([f.id, caseRoot, map['案件'] || '', map['案件連結'] || '', d['路徑'], id || '', JSON.stringify(d['契約基準'] || []), now]);
    });
    const sh = ctx.regSheet;
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, REG_HEAD.length).setValues(rows);
    rows.forEach(function (r) { addReg_(ctx, r); });
    ctx.regJson[f.id] = true;
    const existing = markExisting_(ctx, caseRoot);
    Logger.log('✔ 登記「' + map['案件'] + '」：' + (rows.length - 1 - miss) + ' 個資料夾' + (miss ? '，找不到 ' + miss + ' 個（改回原名後下一輪會補登記）' : '') + '；資料夾裡原有 ' + existing + ' 份檔案標為「已存在」，不送判讀');
  });
}

/** 之前找不到的資料夾，每輪再找一次 */
function retryMissing_(ctx) {
  const data = ctx.regSheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][5] || data[i][4] === ROOT_PATH) continue;
    const id = resolvePath_(ctx, data[i][1], data[i][4]);
    if (id) {
      ctx.regSheet.getRange(i + 1, 6).setValue(id);
      data[i][5] = id; addReg_(ctx, data[i]);
      Logger.log('✔ 補登記：' + data[i][2] + ' / ' + data[i][4]);
    }
  }
}

/** 照「01_第1期/1-4 …」一層一層找子資料夾 */
function resolvePath_(ctx, caseRoot, path) {
  let cur = caseRoot;
  const segs = String(path || '').split('/').filter(String);
  for (let i = 0; i < segs.length; i++) {
    cur = childFolders_(ctx, cur)[segs[i]];
    if (!cur) return '';
  }
  return cur;
}

function childFolders_(ctx, parentId) {
  if (ctx.children[parentId]) return ctx.children[parentId];
  const m = {};
  driveList_("'" + parentId + "' in parents and mimeType = '" + FOLDER_MIME + "' and trashed = false", 'files(id,name)')
    .forEach(function (f) { if (!m[f.name]) m[f.name] = f.id; });
  return (ctx.children[parentId] = m);
}

/** 登記當下資料夾裡已經有的檔案（例如上傳時一起放的契約文件）記成「已存在」，不送判讀 */
function markExisting_(ctx, folderId) {
  const out = [], walk = function (id, depth) {
    if (depth > 8) return;
    driveList_("'" + id + "' in parents and trashed = false", 'files(id,name,mimeType,size)').forEach(function (f) {
      if (f.mimeType === FOLDER_MIME) { walk(f.id, depth + 1); return; }
      if (ctx.logRow[f.id] || !isCandidate_(f)) return;
      out.push([nowStr_(), f.id, f.name, '', '', '', '', '已存在', '', '', '登記時已在資料夾裡']);
      ctx.logRow[f.id] = -1;
    });
  };
  walk(folderId, 0);
  if (out.length) appendLog_(ctx, out);
  return out.length;
}

function addReg_(ctx, r) {
  if (!r[5]) return;
  let rowsList = [];
  try { rowsList = JSON.parse(r[6] || '[]'); } catch (e) { }
  ctx.reg[r[5]] = { caseName: r[2], path: r[4], rows: rowsList };
}

// ============================== 2. 掃描 ==============================

function scanChanges_(ctx) {
  let token = PROPS.getProperty('pageToken');
  if (!token) { PROPS.setProperty('pageToken', startToken_()); Logger.log('記下變動清單起點，下一輪開始掃描'); return; }
  const fields = 'nextPageToken,newStartPageToken,changes(fileId,removed,file(id,name,mimeType,parents,size,trashed))';
  const out = [];
  while (token && !timeUp_(ctx)) {
    const res = listChanges_(token, { pageSize: 500, fields: fields, spaces: 'drive', includeItemsFromAllDrives: true, supportsAllDrives: true });
    (res.changes || []).forEach(function (ch) {
      const f = ch.file;
      if (ch.removed || !f || f.trashed || f.mimeType === FOLDER_MIME) return;
      if (ctx.logRow[f.id] || !isCandidate_(f) || !f.parents || !f.parents.length) return;
      const hit = findCase_(ctx, f.parents[0]);
      if (!hit) return; // 不在已登記的案件資料夾裡
      if (/附件_\d{7}_\d{4}/.test(hit.sub || '')) return; // v3.3：本程式依調檔單產出的附件資料夾，不送判讀
      const skip = CONFIG.excludePathWords.filter(function (w) { return hit.path.indexOf(w) >= 0; })[0];
      out.push([nowStr_(), f.id, f.name, hit.caseName, hit.path + (hit.sub ? '/' + hit.sub : ''),
        hit.rows.map(function (x) { return x['項目'] + ' ' + x.notion; }).join('\n'), '', skip ? '略過' : '待送', '', '', skip ? '資料夾路徑含「' + skip + '」' : '']);
      ctx.logRow[f.id] = -1;
    });
    if (res.newStartPageToken) { token = res.newStartPageToken; PROPS.setProperty('pageToken', token); break; }
    token = res.nextPageToken; PROPS.setProperty('pageToken', token);
  }
  if (out.length) { appendLog_(ctx, out); Logger.log('發現新檔案 ' + out.length + ' 份'); }
}

/** 從檔案所在資料夾往上找，直到碰到已登記的資料夾 */
function findCase_(ctx, folderId) {
  const subs = [];
  let cur = folderId;
  for (let i = 0; i < 12 && cur; i++) {
    const r = ctx.reg[cur];
    if (r) return { caseName: r.caseName, path: r.path, rows: r.rows, sub: subs.reverse().join('/') };
    if (cur === CONFIG.rootFolderId) return null;
    const info = folderInfo_(ctx, cur);
    if (!info) return null;
    subs.push(info.name);
    cur = info.parent;
  }
  return null;
}

/** 檔名開頭是不是民國七碼日期（yyyMMdd，月 01–12、日 01–31，後面不可再接數字） */
function datePrefix_(name) {
  const m = String(name || '').trim().match(/^(\d{3})(\d{2})(\d{2})(?!\d)/);
  return !!m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31;
}

function isCandidate_(f) {
  const name = String(f.name || ''), ext = (name.split('.').pop() || '').toLowerCase();
  if (CONFIG.extensions.indexOf(ext) < 0) return false;
  if (CONFIG.datePrefixOnly !== false && !datePrefix_(name)) return false;
  if (CONFIG.excludeWords.some(function (w) { return name.indexOf(w) >= 0; })) return false;
  if (f.size && Number(f.size) > CONFIG.maxSizeMB * 1048576) return false;
  return true;
}

// ============================== 3. 送件 ==============================

function sendQueue_(ctx) {
  const staging = propFolder_('stagingFolderId');
  if (!staging) throw new Error('還沒執行 setup');
  let sent = 0;
  for (let i = 0; i < ctx.logData.length && sent < CONFIG.maxSendPerRun && !timeUp_(ctx); i++) {
    const row = ctx.logData[i];
    if (row[7] !== '待送') continue;
    if (monthCount_() >= CONFIG.monthlyBudget) { Logger.log('⚠ 本月 Studio 額度已用完，待送的檔案留到下個月或手動處理'); break; }
    const r = i + 2;
    try {
      const name = [row[1], row[3], String(row[4]).split('/').pop(), row[2]].join(SEP);
      const copy = DriveApp.getFileById(row[1]).makeCopy(name, staging);
      setLog_(ctx, r, { 7: copy.getId(), 8: '已送出', 9: nowStr_(), 11: '' });
      sent++; bumpMonth_();
    } catch (e) {
      setLog_(ctx, r, { 8: '失敗', 11: '複製失敗：' + e.message });
    }
  }
  if (sent) Logger.log('送出 ' + sent + ' 份到暫存資料夾（本月累計 ' + monthCount_() + '）');
}

// ============================== 4. 對帳 ==============================

function reconcile_(ctx) {
  const sh = ctx.studioSheet, data = sh.getDataRange().getValues();
  if (!PROPS.getProperty('studioTextFormat')) {
    // 民國日期「115/10/08」會被試算表自動當成西元 115 年，整張改成純文字
    sh.getRange(1, 1, sh.getMaxRows(), Math.max(sh.getLastColumn(), STUDIO_HEAD.length)).setNumberFormat('@');
    PROPS.setProperty('studioTextFormat', '1');
  }
  // v3.2：舊的判讀結果試算表沒有「機關文號」欄，自動補在最後（Studio「Add a row」再對應 agency_no 即可）
  if (data.length && data[0].map(String).indexOf(AGENCY_NO) < 0) {
    sh.getRange(1, data[0].filter(String).length + 1).setValue(AGENCY_NO).setFontWeight('bold');
    data[0][data[0].filter(String).length] = AGENCY_NO;
  }
  if (data.length < 2) { Logger.log('判讀結果試算表還沒有資料'); return; }
  const h = data[0].map(String), col = function (n) { return h.indexOf(n); };
  const iName = col('複本檔名'), iSync = col('同步時間');
  if (iName < 0 || iSync < 0) throw new Error('判讀結果試算表第一列的欄名被改掉了');
  const bridge = getBridge_();
  let bh = bridge.getRange(1, 1, 1, bridge.getLastColumn()).getValues()[0].map(String);
  if (bh.indexOf(AGENCY_NO) < 0) {
    bridge.getRange(1, bh.filter(String).length + 1).setValue(AGENCY_NO);
    bh = bridge.getRange(1, 1, 1, bridge.getLastColumn()).getValues()[0].map(String);
  }
  const bIdCol = bh.indexOf('檔案ID');
  const done = {};
  if (bridge.getLastRow() > 1) bridge.getRange(2, bIdCol + 1, bridge.getLastRow() - 1, 1).getValues().forEach(function (v) { if (v[0]) done[v[0]] = true; });

  const copyRow = {};
  ctx.logData.forEach(function (row, k) { if (row[6]) copyRow[String(row[6])] = k + 2; });
  /** 從「複本檔名」找回送件紀錄：先看開頭的原檔ID，再找格子裡任何像檔案ID的字串（原檔ID或複本ID，例如貼成連結時） */
  const findRow = function (s) {
    const cells = [s[iName]].concat(s.filter(function (x, j) { return j !== iName && j !== iSync; }));
    for (let c = 0; c < cells.length; c++) {
      const text = String(cells[c] == null ? '' : cells[c]);
      const ids = [text.split(SEP)[0].trim()].concat(text.match(/[-\w]{20,}/g) || []);
      for (let k = 0; k < ids.length; k++) {
        if (ctx.logRow[ids[k]] > 0) return { r: ctx.logRow[ids[k]], id: ids[k] };
        if (copyRow[ids[k]]) return { r: copyRow[ids[k]], id: ctx.logData[copyRow[ids[k]] - 2][1] };
      }
    }
    return null;
  };

  let n = 0, synced = 0;
  const miss = [];
  for (let i = 1; i < data.length; i++) {
    const s = data[i];
    if (s.every(function (x) { return x === '' || x == null; })) continue;
    if (s[iSync] && String(s[iSync]).indexOf('找不到') !== 0) { synced++; continue; }
    const hit = findRow(s);
    if (!hit) {
      miss.push('第 ' + (i + 1) + ' 列，複本檔名＝「' + String(s[iName] || '（空白）').slice(0, 80) + '」');
      if (!s[iSync]) sh.getRange(i + 1, iSync + 1).setValue('找不到送件紀錄 ' + nowStr_());
      continue;
    }
    const r = hit.r, origId = hit.id;
    const row = ctx.logData[r - 2], v = function (n) { const j = col(n); return j < 0 ? '' : cellText_(s[j]); };
    const relevant = !/^(否|不|no|false)/i.test(v('是否相關'));
    if (!done[origId]) {
      const val = {
        '建檔時間': nowStr_(), '檔案ID': origId, '案號資料夾': row[3], '階段資料夾': row[4], '檔名': row[2],
        '檔名日期': (String(row[2]).match(/^\d{6,7}/) || [''])[0], '文別': v('文別'), '案名（內文）': v('案名'), '案號（內文）': v('案號'),
        '來文機關／廠商': v('來文機關'), '發文字號': v('發文字號'), '發文日': v('發文日'), '主旨': v('主旨'),
        '發文目的': relevant ? v('發文目的') : (v('發文目的') || v('判斷理由')), '建議小項': relevant ? v('建議小項') : '略過',
        '需記日期': relevant ? v('需記日期') : '否', '內容重點': v('內容重點'), '補足期限': v('補足期限'),
        '處理狀態': relevant ? '' : '自動略過', '備註': relevant ? '' : '判讀為無關：' + v('判斷理由'),
      };
      val[BRIDGE_EXTRA] = row[5];
      val[AGENCY_NO] = v(AGENCY_NO).replace(/[^\d]/g, '').length >= 8 ? v(AGENCY_NO).replace(/[^\d]/g, '') : '';
      // 先設成純文字再寫，免得「115/10/08」被當成西元 115 年
      bridge.getRange(bridge.getLastRow() + 1, 1, 1, bh.length).setNumberFormat('@')
        .setValues([bh.map(function (k) { return val[k] == null ? '' : val[k]; })]);
      done[origId] = true;
    }
    setLog_(ctx, r, { 8: relevant ? '已判讀' : '已判讀（無關）', 10: nowStr_(), 11: relevant ? '' : v('判斷理由') });
    if (row[6]) { try { DriveApp.getFileById(row[6]).setTrashed(true); } catch (e) { } }
    sh.getRange(i + 1, iSync + 1).setValue(nowStr_());
    n++;
  }
  Logger.log('判讀結果：共 ' + (n + synced + miss.length) + ' 列；之前已同步 ' + synced + '、這輪寫入國網版試算表 ' + n + '、對不到送件紀錄 ' + miss.length);
  if (miss.length) Logger.log('⚠ 對不到的列（請確認 Studio「Add a row」的「複本檔名」接的是啟動條件的「Name of item」）：\n  ' + miss.join('\n  '));
}

/** 格子轉文字；日期一律寫成民國 yyy/mm/dd（試算表會把「115/10/08」當成西元 115 年） */
function cellText_(x) {
  if (x == null) return '';
  if (Object.prototype.toString.call(x) === '[object Date]' && !isNaN(x.getTime())) {
    let y = x.getFullYear();
    if (y > 1911) y -= 1911;
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return y + '/' + p(x.getMonth() + 1) + '/' + p(x.getDate());
  }
  return String(x).trim();
}

function markFailed_(ctx) {
  const limit = Date.now() - CONFIG.failAfterMinutes * 60000;
  ctx.logData.forEach(function (row, i) {
    if (row[7] !== '已送出' || !row[8]) return;
    const t = parseTime_(row[8]);
    if (t && t < limit) setLog_(ctx, i + 2, { 8: '失敗', 11: '送出 ' + CONFIG.failAfterMinutes + ' 分鐘後還沒有判讀結果；到 Studio 看執行紀錄，修好後執行 resendFailed' });
  });
}

function requeue_(ctx, r) {
  const row = ctx.logData[r - 2];
  if (row[6]) { try { DriveApp.getFileById(row[6]).setTrashed(true); } catch (e) { } }
  setLog_(ctx, r, { 7: '', 8: '待送', 9: '', 10: '', 11: '重送' });
}

// ============================== 5. 採購單位例稿同步 ==============================
//
// 採購單位的例稿資料夾（階段資料夾裡放「…簽稿.docx」等，新版直接取代舊檔）
//   → 每 24 小時掃描一次：檔名含「簽稿／函稿／公文稿」的 .docx，跟上次記錄比對上傳時間
//   → 有新版：舊版標「已取代」、新版寫進國網版試算表「例稿」分頁，立即生效
//   → 轉成 Google 文件取出全文（寫進「例稿全文」），另存 PDF 複本到例稿暫存資料夾
//   → Workspace Studio 流程「履約例稿解析」抽出段落骨架，寫進「例稿解析結果」試算表
//   → 下一輪把骨架搬到國網版試算表「例稿」分頁，複本移到垃圾桶
//   → 履約助手網頁「進度對帳」出現紅色「例稿異動」卡片，按「知道了」收起
// 第一次掃描到的例稿全部當成「基準」（不出卡片）。和公文判讀共用每月 Studio 額度。

/** 例稿第一次設定：建立例稿暫存資料夾、例稿解析結果試算表、國網版試算表「例稿」分頁 */
function templateSetup() {
  const root = tplRoot_();
  Logger.log('✔ 採購單位例稿資料夾：' + root.getName());

  let staging = propFolder_('tplStagingFolderId');
  if (!staging) {
    staging = DriveApp.getRootFolder().createFolder('履約例稿AI解析暫存（Studio 監看，請勿手動放檔）');
    PROPS.setProperty('tplStagingFolderId', staging.getId());
  }
  Logger.log('✔ 例稿暫存資料夾：' + staging.getName() + '\n   ' + staging.getUrl());

  let studio = propSheet_('tplStudioSheetId');
  if (!studio) {
    studio = SpreadsheetApp.create('履約例稿解析結果（Studio 寫入，請勿分享）');
    const s = studio.getSheets()[0]; s.setName('解析結果'); writeHead_(s, TPL_STUDIO_HEAD);
    s.getRange(1, 1, s.getMaxRows(), TPL_STUDIO_HEAD.length).setNumberFormat('@');
    PROPS.setProperty('tplStudioSheetId', studio.getId());
  }
  Logger.log('✔ 例稿解析結果試算表：' + studio.getUrl() + '\n   ⚠ 這份不要分享給任何人，分享了 Studio 就寫不進去。');

  const ss = SpreadsheetApp.openById(CONFIG.bridgeSheetId);
  let sh = ss.getSheetByName(CONFIG.templateTab);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.templateTab);
    sh.getRange(1, 1, sh.getMaxRows(), TPL_HEAD.length).setNumberFormat('@');
    writeHead_(sh, TPL_HEAD);
    Logger.log('✔ 國網版試算表新增分頁「' + CONFIG.templateTab + '」');
  } else {
    Logger.log('✔ 國網版試算表已有分頁「' + CONFIG.templateTab + '」');
  }
  Logger.log('\n下一步：\n  1. 執行 templateInventory 看看會抓到哪些例稿、要用多少 Studio 額度\n  2. 照 AI部署指引.md 第 5.3 節到 Workspace Studio 建立流程「履約例稿解析」（監看上面的例稿暫存資料夾、寫入上面的例稿解析結果試算表）\n  3. 執行 templateScanNow 建立基準');
}

/** 盤點：只列出會被當成公文例稿的檔案，不寫入、不送 Studio */
function templateInventory() {
  const ctx = { t0: Date.now() };
  const res = tplList_(ctx);
  const groups = {};
  res.files.forEach(function (f) { (groups[f.path] = groups[f.path] || []).push(f); });
  Object.keys(groups).sort().forEach(function (p) {
    Logger.log(p);
    groups[p].forEach(function (f) { Logger.log('    ' + f.name + '（' + f.kind + '，上傳 ' + f.uploaded + '）'); });
  });
  Logger.log('\n共 ' + res.files.length + ' 份公文例稿，分布在 ' + Object.keys(groups).length + ' 個資料夾。');
  if (res.others.length) {
    Logger.log('\n沒有當成公文例稿的檔案 ' + res.others.length + ' 個（書表範例等；如果裡面有例稿，請告訴 Claude 調整規則）：');
    res.others.slice(0, 80).forEach(function (o) { Logger.log('    ' + o.path + ' / ' + o.name); });
    if (res.others.length > 80) Logger.log('    …另有 ' + (res.others.length - 80) + ' 個沒列出');
  }
  if (!res.complete) Logger.log('⚠ 資料夾太大，這次沒掃完（超過 ' + CONFIG.maxSeconds + ' 秒）');
  const left = CONFIG.monthlyBudget - monthCount_();
  Logger.log('建立基準需要 ' + res.files.length + ' 次 Studio；本月還剩約 ' + left + ' 次（每輪最多送 ' + CONFIG.templateMaxPerRun + ' 份）。');
}

/** 立刻掃描例稿資料夾並送出／對帳（第一次建立基準、或不想等 24 小時時用） */
function templateScanNow() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { Logger.log('另一輪還在跑，稍後再試'); return; }
  try { templateTick_({ t0: Date.now() }, true); }
  finally { lock.releaseLock(); }
}

/** 把解析「失敗」的例稿改回「待送」 */
function resendTemplateFailed() {
  const t = tplLoad_();
  let n = 0;
  t.data.forEach(function (row, i) {
    if (row[t.c['解析']] !== '失敗') return;
    const cp = row[t.c['複本ID']];
    if (cp) { try { DriveApp.getFileById(cp).setTrashed(true); } catch (e) { } }
    tplSet_(t, i, { '解析': '待送', '複本ID': '', '送出時間': '', '備註': '重送' });
    n++;
  });
  Logger.log('已把 ' + n + ' 份解析失敗的例稿改回「待送」');
}

function templateTick_(ctx, force) {
  if (!tplReady_()) return;
  try {
    const t = tplLoad_();
    const last = Number(PROPS.getProperty('tplLastScan') || 0);
    if ((force || Date.now() - last > CONFIG.templateScanHours * 3600000) && !timeUp_(ctx)) tplScan_(ctx, t);
    tplSend_(ctx, t);
    tplReconcile_(t);
    tplMarkFailed_(t);
  } catch (e) {
    Logger.log('⚠ 例稿同步出錯（不影響公文送件）：' + e.message);
  }
}

function tplReady_() {
  return !/請貼上/.test(CONFIG.templateRootId) && !!PROPS.getProperty('tplStagingFolderId') && !!PROPS.getProperty('tplStudioSheetId');
}

function templateStatus_() {
  if (/請貼上/.test(CONFIG.templateRootId)) { Logger.log('例稿同步：尚未設定（templateRootId 還沒填）'); return; }
  if (!tplReady_()) { Logger.log('例稿同步：還沒執行 templateSetup'); return; }
  const t = tplLoad_(), st = {}, ps = {};
  t.data.forEach(function (r) { st[r[t.c['狀態']]] = (st[r[t.c['狀態']]] || 0) + 1; ps[r[t.c['解析']]] = (ps[r[t.c['解析']]] || 0) + 1; });
  const fmt = function (o) { return Object.keys(o).map(function (k) { return (k || '（空白）') + ' ' + o[k]; }).join('、') || '（還沒有）'; };
  const last = Number(PROPS.getProperty('tplLastScan') || 0);
  Logger.log('例稿同步：狀態 ' + fmt(st) + '；解析 ' + fmt(ps) + '；上次掃描 ' + (last ? Utilities.formatDate(new Date(last), TZ, 'yyyy-MM-dd HH:mm') : '還沒掃過') + (PROPS.getProperty('tplBaselineDone') ? '' : '（下次掃描會建立基準）'));
}

function tplRoot_() {
  if (/請貼上/.test(CONFIG.templateRootId)) throw new Error('請先在程式最上面填 templateRootId（採購單位例稿資料夾的 ID）');
  try { return DriveApp.getFolderById(CONFIG.templateRootId); }
  catch (e) { throw new Error('打不開採購單位例稿資料夾，請確認 templateRootId 正確、公務帳號有讀取權限：' + e.message); }
}

/** 檔名是不是公文例稿；是就回傳公文種類（簽、函、簽稿…），不是回傳空字串 */
function tplKind_(name) {
  const base = String(name || '').replace(/\.[^.]+$/, '').replace(/\s*[（(][^）)]*[）)]\s*$/, '').trim();
  const hit = CONFIG.templateWords.filter(function (w) { return base.indexOf(w) >= 0; })[0];
  if (hit) return hit;
  return CONFIG.templateEndWords.filter(function (w) { return base.slice(-w.length) === w; })[0] || '';
}

/** 例稿鍵的檔名部分：檔名開頭有編號（「01_書面驗收簽」的 01）就用編號，沒有就用去掉副檔名、結尾括號的檔名 */
function tplIdPart_(name) {
  const base = String(name || '').replace(/\.[^.]+$/, '').replace(/\s*[（(][^）)]*[）)]\s*$/, '').trim();
  const m = base.match(/^(\d{1,3})\s*[_\-－.、\s]/);
  return m ? m[1] : base;
}

/** 走遍例稿資料夾（含捷徑），找出公文例稿 .docx */
function tplList_(ctx) {
  const files = [], others = [];
  let complete = true;
  const seenFolder = {};
  const walk = function (id, path, depth) {
    if (depth > 10 || seenFolder[id]) return;
    seenFolder[id] = true;
    if (timeUp_(ctx)) { complete = false; return; }
    driveList_("'" + id + "' in parents and trashed = false", 'files(id,name,mimeType,modifiedTime,shortcutDetails)').forEach(function (f) {
      if (!complete) return;
      // 捷徑：資料夾捷徑走進去，檔案捷徑改看原檔
      if (f.mimeType === 'application/vnd.google-apps.shortcut' && f.shortcutDetails) {
        if (f.shortcutDetails.targetMimeType === FOLDER_MIME) { walk(f.shortcutDetails.targetId, path ? path + '/' + f.name : f.name, depth + 1); return; }
        try { const t = Drive.Files.get(f.shortcutDetails.targetId, { fields: 'id,name,mimeType,modifiedTime', supportsAllDrives: true }); f = { id: t.id, name: f.name, mimeType: t.mimeType, modifiedTime: t.modifiedTime }; }
        catch (e) { others.push({ path: path || TPL_TOP, name: f.name + '（捷徑，打不開原檔）' }); return; }
      }
      if (f.mimeType === FOLDER_MIME) { walk(f.id, path ? path + '/' + f.name : f.name, depth + 1); return; }
      const name = String(f.name || ''), ext = (name.split('.').pop() || '').toLowerCase();
      const kind = tplKind_(name);
      if (ext !== 'docx' || !kind || name.indexOf('~$') === 0) { others.push({ path: path || TPL_TOP, name: name, id: f.id, ext: ext, uploaded: f.modifiedTime ? Utilities.formatDate(new Date(f.modifiedTime), TZ, 'yyyy-MM-dd HH:mm:ss') : '' }); return; }
      files.push({ id: f.id, name: name, path: path || TPL_TOP, kind: kind,
        uploaded: Utilities.formatDate(new Date(f.modifiedTime), TZ, 'yyyy-MM-dd HH:mm:ss') });
    });
  };
  walk(CONFIG.templateRootId, '', 0);
  // 例稿鍵＝資料夾路徑｜編號或檔名；同資料夾撞鍵時再加完整檔名
  const cnt = {};
  files.forEach(function (f) { f.key = f.path + SEP + tplIdPart_(f.name); cnt[f.key] = (cnt[f.key] || 0) + 1; });
  files.forEach(function (f) { if (cnt[f.key] > 1) f.key += SEP + f.name; });
  return { files: files, others: others, skipped: others.length, complete: complete };
}

/** 讀國網版試算表「例稿」分頁（依欄名存取，網頁加欄也不受影響） */
function tplLoad_() {
  const sh = SpreadsheetApp.openById(CONFIG.bridgeSheetId).getSheetByName(CONFIG.templateTab);
  if (!sh) throw new Error('國網版試算表裡找不到分頁「' + CONFIG.templateTab + '」，請先執行 templateSetup');
  const all = sh.getDataRange().getValues();
  const head = all[0].map(String), c = {};
  TPL_HEAD.forEach(function (k) {
    c[k] = head.indexOf(k);
    if (c[k] < 0) throw new Error('「' + CONFIG.templateTab + '」分頁第一列找不到「' + k + '」欄，請確認欄名沒有被改掉');
  });
  const width = head.length;
  const data = all.slice(1).map(function (r) { return r.map(cellText_); });
  return { sh: sh, c: c, width: width, data: data };
}

/** i：data 的索引（0 起算）；cells：{欄名: 值} */
function tplSet_(t, i, cells) {
  Object.keys(cells).forEach(function (k) {
    t.sh.getRange(i + 2, t.c[k] + 1).setNumberFormat('@').setValue(cells[k]);
    t.data[i][t.c[k]] = cells[k];
  });
}

function tplAppend_(t, obj) {
  const row = [];
  for (let j = 0; j < t.width; j++) row.push('');
  Object.keys(obj).forEach(function (k) { row[t.c[k]] = obj[k]; });
  t.sh.getRange(t.data.length + 2, 1, 1, t.width).setNumberFormat('@').setValues([row]);
  t.data.push(row);
}

function tplScan_(ctx, t) {
  const res = tplList_(ctx);
  if (!res.complete) { Logger.log('⚠ 例稿資料夾這輪沒掃完，下一輪再掃'); return; }
  const baseline = !PROPS.getProperty('tplBaselineDone');
  const cur = {};
  t.data.forEach(function (r, i) { if (r[t.c['狀態']] === '現行') cur[r[t.c['例稿鍵']]] = i; });
  const seen = {}, now = nowStr_();
  let added = 0, replaced = 0, removed = 0;
  // 採購單位換檔時改了檔名（鍵對不上）：同一個資料夾剛好一份新檔、一份消失，就當成新版取代舊版
  const pathOf = function (k) { return String(k).split(SEP)[0]; };
  const newKeys = {}, goneKeys = {};
  res.files.forEach(function (f) { if (cur[f.key] === undefined) (newKeys[f.path] = newKeys[f.path] || []).push(f); });
  const fileKeys = {};
  res.files.forEach(function (f) { fileKeys[f.key] = true; });
  Object.keys(cur).forEach(function (k) { if (!fileKeys[k]) (goneKeys[pathOf(k)] = goneKeys[pathOf(k)] || []).push(k); });
  Object.keys(newKeys).forEach(function (p) {
    if (newKeys[p].length === 1 && goneKeys[p] && goneKeys[p].length === 1) newKeys[p][0].key = goneKeys[p][0];
  });
  res.files.forEach(function (f) {
    seen[f.key] = true;
    const i = cur[f.key];
    if (i !== undefined && t.data[i][t.c['檔案ID']] === f.id && t.data[i][t.c['上傳時間']] === f.uploaded) return;
    if (i !== undefined) { tplSet_(t, i, { '狀態': '已取代' }); replaced++; }
    tplAppend_(t, { '例稿鍵': f.key, '階段路徑': f.path, '檔名': f.name, '檔案ID': f.id, '上傳時間': f.uploaded, '偵測時間': now,
      '狀態': '現行', '解析': '待送', '基準': baseline ? '是' : '', '知悉': baseline ? '基準' : '' });
    added++;
  });
  Object.keys(cur).forEach(function (k) {
    if (seen[k]) return;
    tplSet_(t, cur[k], { '狀態': '已撤下', '備註': '採購單位資料夾裡已經沒有這份例稿（' + now + ' 發現）', '知悉': '', '知悉時間': '' });
    removed++;
  });
  PROPS.setProperty('tplLastScan', String(Date.now()));
  try { formSync_(ctx, res); } catch (e) { Logger.log('⚠ 書表同步出錯（不影響例稿）：' + e.message); }
  try { procMirror_(ctx, res); } catch (e) { Logger.log('⚠ 複製採購單位例稿到 01_採購單位 出錯（不影響例稿）：' + e.message); }
  if (baseline) { PROPS.setProperty('tplBaselineDone', '1'); Logger.log('✔ 例稿基準建立：' + added + ' 份（不會出現在網頁的例稿異動卡片）'); }
  else Logger.log('例稿掃描：共 ' + res.files.length + ' 份；新版 ' + added + '（其中取代舊版 ' + replaced + '）、撤下 ' + removed);
}

function tplSend_(ctx, t) {
  const staging = propFolder_('tplStagingFolderId');
  if (!staging) throw new Error('還沒執行 templateSetup');
  let sent = 0;
  for (let i = 0; i < t.data.length && sent < CONFIG.templateMaxPerRun && !timeUp_(ctx); i++) {
    const row = t.data[i];
    if (row[t.c['解析']] !== '待送') continue;
    if (monthCount_() >= CONFIG.monthlyBudget) { Logger.log('⚠ 本月 Studio 額度已用完，待送的例稿留到下個月'); break; }
    const id = row[t.c['檔案ID']], name = row[t.c['檔名']];
    try {
      const conv = tplConvert_(id);
      const copyName = [TPL_PREFIX, id, String(row[t.c['階段路徑']]).split('/').pop(), name.replace(/\.docx$/i, '')].join(SEP) + '.pdf';
      const copy = staging.createFile(conv.pdf.setName(copyName));
      tplSet_(t, i, { '例稿全文': conv.text.slice(0, TPL_MAX_TEXT), '複本ID': copy.getId(), '解析': '已送出', '送出時間': nowStr_(), '備註': conv.text.length > TPL_MAX_TEXT ? '全文太長，已截斷' : '' });
      sent++; bumpMonth_();
    } catch (e) {
      tplSet_(t, i, { '解析': '失敗', '備註': '轉檔失敗：' + e.message });
    }
  }
  if (sent) Logger.log('送出 ' + sent + ' 份例稿到例稿暫存資料夾（本月 Studio 累計 ' + monthCount_() + '）');
}

/** docx → 暫時的 Google 文件（取全文、匯出 PDF）→ 暫時檔移到垃圾桶 */
function tplConvert_(fileId) {
  // 一定要指定放在「我的雲端硬碟」，不指定的話複本會跟原檔放在採購單位的資料夾
  const tmp = Drive.Files.copy({ name: '履約例稿轉檔暫存（可刪）', mimeType: MimeType.GOOGLE_DOCS, parents: [DriveApp.getRootFolder().getId()] }, fileId, { supportsAllDrives: true });
  try {
    const text = DocumentApp.openById(tmp.id).getBody().getText();
    const pdf = DriveApp.getFileById(tmp.id).getAs(MimeType.PDF);
    return { text: text, pdf: pdf };
  } finally {
    try { DriveApp.getFileById(tmp.id).setTrashed(true); } catch (e) { }
  }
}

function tplReconcile_(t) {
  const ss = propSheet_('tplStudioSheetId');
  if (!ss) return;
  const sh = ss.getSheetByName('解析結果'), data = sh.getDataRange().getValues();
  if (data.length < 2) return;
  const h = data[0].map(String), col = function (n) { return h.indexOf(n); };
  const iName = col('複本檔名'), iSync = col('同步時間');
  if (iName < 0 || iSync < 0) throw new Error('例稿解析結果試算表第一列的欄名被改掉了');
  // 先用複本ID找，找不到再用原檔ID找還在等結果的那一列
  const findRow = function (s) {
    const text = s.filter(function (x, j) { return j !== iSync; }).map(function (x) { return String(x == null ? '' : x); }).join(' ');
    const parts = String(s[iName] == null ? '' : s[iName]).split(SEP);
    const ids = (parts[0].trim() === TPL_PREFIX && parts[1] ? [parts[1].trim()] : []).concat(text.match(/[-\w]{20,}/g) || []);
    for (let k = 0; k < ids.length; k++) {
      for (let i = t.data.length - 1; i >= 0; i--) if (t.data[i][t.c['複本ID']] === ids[k]) return i;
    }
    for (let k = 0; k < ids.length; k++) {
      for (let i = t.data.length - 1; i >= 0; i--) if (t.data[i][t.c['檔案ID']] === ids[k] && t.data[i][t.c['解析']] !== '完成') return i;
    }
    return -1;
  };
  let n = 0;
  const miss = [];
  for (let r = 1; r < data.length; r++) {
    const s = data[r];
    if (s.every(function (x) { return x === '' || x == null; })) continue;
    if (s[iSync] && String(s[iSync]).indexOf('找不到') !== 0) continue;
    const i = findRow(s);
    if (i < 0) {
      miss.push('第 ' + (r + 1) + ' 列，複本檔名＝「' + String(s[iName] || '（空白）').slice(0, 80) + '」');
      if (!s[iSync]) sh.getRange(r + 1, iSync + 1).setValue('找不到例稿紀錄 ' + nowStr_());
      continue;
    }
    const v = function (k) { const j = col(k); return j < 0 ? '' : cellText_(s[j]); };
    tplSet_(t, i, { '骨架': v('骨架'), '文別': v('文別'), '用途': v('用途'), '附件': v('附件'), '注意事項': v('注意事項'), '解析': '完成', '完成時間': nowStr_(), '備註': '' });
    const cp = t.data[i][t.c['複本ID']];
    if (cp) { try { DriveApp.getFileById(cp).setTrashed(true); } catch (e) { } }
    sh.getRange(r + 1, iSync + 1).setValue(nowStr_());
    n++;
  }
  if (n) Logger.log('例稿解析結果：這輪寫入國網版試算表 ' + n + ' 份');
  if (miss.length) Logger.log('⚠ 例稿解析結果對不到的列（請確認 Studio「Add a row」的「複本檔名」接的是「Name of item」）：\n  ' + miss.join('\n  '));
}

function tplMarkFailed_(t) {
  const limit = Date.now() - CONFIG.failAfterMinutes * 60000;
  t.data.forEach(function (row, i) {
    if (row[t.c['解析']] !== '已送出') return;
    const s = parseTime_(row[t.c['送出時間']]);
    if (s && s < limit) tplSet_(t, i, { '解析': '失敗', '備註': '送出 ' + CONFIG.failAfterMinutes + ' 分鐘後還沒有解析結果；到 Studio 看「履約例稿解析」的執行紀錄，修好後執行 resendTemplateFailed（網頁暫時用例稿全文擬稿）' });
  });
}

// ============================== 6. 結案封存 ==============================
//
// 履約助手網頁「結案封存」：承辦人下載結案總表、網頁清掉 Notion 的資料後，在國網版試算表「結案封存」分頁寫一列（狀態「待處理」）
//   → 本程式每輪最先處理：
//       1. 資料夾登記：刪掉這個案件的列，對照檔 ID 記進「已封存」，之後不再重新登記、不再監看這個案件的資料夾
//       2. 送件紀錄：刪掉這個案件資料夾裡所有檔案（含「已存在」）與網頁指定檔案的列
//       3. 判讀結果：刪掉對應的列
//       4. 國網版試算表「履約紀錄專用」：刪掉網頁指定的檔案ID、以及案號資料夾是這個案件的列
//       5. 國網版試算表「通知紀錄」：刪掉這個案件契約基準的列
//   → 狀態寫「已完成」與刪除筆數（網頁的「封存紀錄」讀這裡，這列申請保留當紀錄）；失敗寫「失敗」，修好後把狀態改回「待處理」會重做
// 案件資料夾與裡面的檔案一律不動。試算表的列刪了不能還原（內容已在網頁下載的結案總表裡）。

const ARC_TAB = '結案封存';
const ARC_HEAD = ['申請時間', '案件', '案件全名', '契約編號', '案件連結', '檔案ID', '契約基準ID', '狀態', '處理時間', '結果'];

/** 立刻處理待處理的結案封存申請 */
function archiveNow() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('自動執行正在跑，請稍後再試'); return; }
  try { archiveTick_(loadCtx_()); } finally { lock.releaseLock(); }
}

function archiveTick_(ctx) {
  const ss = SpreadsheetApp.openById(CONFIG.bridgeSheetId), sh = ss.getSheetByName(ARC_TAB);
  if (!sh || sh.getLastRow() < 2) return;
  const data = sh.getDataRange().getValues(), h = data[0].map(function (x) { return String(x).trim(); }), c = {};
  ARC_HEAD.forEach(function (k) { c[k] = h.indexOf(k); });
  if (c['案件連結'] < 0 || c['狀態'] < 0) { Logger.log('⚠ 國網版試算表「' + ARC_TAB + '」第一列的欄名被改掉了，結案封存沒有處理'); return; }
  const cell = function (row, k) { return c[k] < 0 ? '' : String(row[c[k]] == null ? '' : row[c[k]]).trim(); };
  for (let i = 1; i < data.length && !timeUp_(ctx); i++) {
    const row = data[i], st = cell(row, '狀態');
    if ((st && st !== '待處理') || !cell(row, '案件連結')) continue;
    const put = function (status, result) {
      sh.getRange(i + 1, c['狀態'] + 1).setValue(status);
      if (c['處理時間'] >= 0) sh.getRange(i + 1, c['處理時間'] + 1).setValue(nowStr_());
      if (c['結果'] >= 0) sh.getRange(i + 1, c['結果'] + 1).setValue(result);
    };
    try {
      const msg = archiveCase_(ctx, ss, { name: cell(row, '案件'), url: cell(row, '案件連結'), files: cell(row, '檔案ID'), base: cell(row, '契約基準ID') });
      put('已完成', msg);
      Logger.log('✔ 結案封存「' + cell(row, '案件') + '」：' + msg);
    } catch (e) {
      put('失敗', '公務端清除失敗：' + e.message + '（修好後把狀態改回「待處理」會重做）');
      Logger.log('⚠ 結案封存「' + cell(row, '案件') + '」失敗：' + e.message);
    }
  }
}

function archiveCase_(ctx, ss, cmd) {
  const casePid = pid_(cmd.url), fileSet = {}, baseSet = {}, names = {}, roots = {}, maps = {}, copies = {};
  if (!casePid) throw new Error('案件連結 欄沒有 Notion 網址');
  splitIds_(cmd.files).forEach(function (x) { fileSet[x] = true; });
  splitIds_(cmd.base).forEach(function (x) { const p = pid_(x); if (p) baseSet[p] = true; });
  if (cmd.name) names[cmd.name] = true;

  // 1. 資料夾登記：找出這個案件的資料夾，記下對照檔不再登記
  ctx.regSheet.getDataRange().getValues().slice(1).forEach(function (r) {
    if (pid_(r[3]) !== casePid) return;
    if (r[0]) maps[r[0]] = true;
    if (r[1]) roots[r[1]] = true;
    if (r[2]) names[r[2]] = true;
  });
  Object.keys(roots).forEach(function (id) { walkFiles_(id, 0, fileSet); });
  const arch = ctx.archived;
  Object.keys(maps).forEach(function (id) { arch[id] = nowStr_(); });
  PROPS.setProperty('archivedMaps', JSON.stringify(arch));
  const nReg = deleteRows_(ctx.regSheet, function (r) { return pid_(r[3]) === casePid; });

  // 2. 送件紀錄
  const mine = function (r) { return fileSet[String(r[1])] || (r[3] && names[String(r[3])]); };
  ctx.logSheet.getDataRange().getValues().slice(1).forEach(function (r) { if (mine(r)) { fileSet[String(r[1])] = true; if (r[6]) copies[String(r[6])] = true; } });
  const nLog = deleteRows_(ctx.logSheet, mine);

  // 3. 判讀結果（複本檔名開頭是原檔 ID）
  const nStudio = deleteRows_(ctx.studioSheet, function (r) {
    const t = String(r[0] == null ? '' : r[0]), ids = [t.split(SEP)[0].trim()].concat(t.match(/[-\w]{20,}/g) || []);
    return ids.some(function (x) { return fileSet[x] || copies[x]; });
  });

  // 4. 國網版試算表「履約紀錄專用」
  const bridge = getBridge_(), bh = bridge.getRange(1, 1, 1, bridge.getLastColumn()).getValues()[0].map(String);
  const iId = bh.indexOf('檔案ID'), iCase = bh.indexOf('案號資料夾');
  const nBridge = deleteRows_(bridge, function (r) {
    return (iId >= 0 && fileSet[String(r[iId]).trim()]) || (iCase >= 0 && names[String(r[iCase]).trim()]);
  });

  // 5. 國網版試算表「通知紀錄」
  let nNote = 0;
  const ns = ss.getSheetByName('通知紀錄');
  if (ns && ns.getLastRow() > 1) {
    const iB = ns.getRange(1, 1, 1, ns.getLastColumn()).getValues()[0].map(String).indexOf('契約基準ID');
    if (iB >= 0) nNote = deleteRows_(ns, function (r) { return baseSet[pid_(r[iB])]; });
  }

  // 重新載入送件紀錄與登記，後面的步驟才不會用到已刪掉的列
  ctx.reg = {}; ctx.regJson = {};
  ctx.regSheet.getDataRange().getValues().slice(1).forEach(function (r) { ctx.regJson[r[0]] = true; addReg_(ctx, r); });
  ctx.logData = ctx.logSheet.getDataRange().getValues().slice(1); ctx.logRow = {};
  ctx.logData.forEach(function (r, i) { if (r[1]) ctx.logRow[r[1]] = i + 2; });

  return '已刪除：履約紀錄專用 ' + nBridge + ' 列、通知紀錄 ' + nNote + ' 列、送件紀錄 ' + nLog + ' 列、判讀結果 ' + nStudio + ' 列、資料夾登記 ' + nReg + ' 列；'
    + (Object.keys(roots).length ? '不再監看這個案件的資料夾' : '這個案件沒有登記過資料夾') + '（資料夾與檔案未動）';
}

/** 列出資料夾底下所有檔案的 ID（含子資料夾） */
function walkFiles_(id, depth, set) {
  if (depth > 10) return;
  driveList_("'" + id + "' in parents and trashed = false", 'files(id,mimeType)').forEach(function (f) {
    if (f.mimeType === FOLDER_MIME) walkFiles_(f.id, depth + 1, set); else set[f.id] = true;
  });
}

/** 刪掉符合條件的列（第 1 列是欄名），由下往上一段一段刪；回傳刪了幾列 */
function deleteRows_(sh, pred) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const data = sh.getRange(2, 1, last - 1, Math.max(1, sh.getLastColumn())).getValues(), hit = [];
  data.forEach(function (r, i) { if (pred(r)) hit.push(i + 2); });
  if (!hit.length) return 0;
  // 不能把凍結列以外的列全部刪光，先在最後補一列空白
  if (hit.length >= sh.getMaxRows() - sh.getFrozenRows()) sh.insertRowsAfter(sh.getMaxRows(), 1);
  for (let k = hit.length - 1; k >= 0;) {
    let end = hit[k], start = end;
    while (k - 1 >= 0 && hit[k - 1] === start - 1) { k--; start--; }
    sh.deleteRows(start, end - start + 1);
    k--;
  }
  return hit.length;
}

function pid_(u) { return (String(u || '').replace(/-/g, '').match(/[0-9a-f]{32}/i) || [''])[0].toLowerCase(); }
function splitIds_(s) { return String(s || '').split(/[\s,，]+/).map(function (x) { return x.trim(); }).filter(String); }

// ============================== 7. 書表與附件製作（v3.2） ==============================
//
// 書表：例稿資料夾裡不是公文例稿的 .docx／.xlsx（檢核表、紀錄表等）。每天跟例稿一起掃描，新版就轉成 Google 文件／試算表，
//   抽出結構（段落、表格每一格的文字；試算表每一格）寫進國網版試算表「書表」分頁。不寫死格子位置：網頁的 Claude 看結構決定填哪裡。
// 調檔：履約助手網頁擬簽主驗時，在國網版試算表「調檔」分頁寫一列（狀態「待處理」，「調檔單」欄是 JSON）。本程式每輪處理一張：
//   在「輸出路徑」資料夾（例如 04_第4期/4-9 第4期款驗收付款）底下建「簽主驗附件_yyyMMdd_HHmm」，依單產出「附件N-名稱」：
//     填表   依網頁給的指令（ops）填好書表，存 .docx／.xlsx（可再修改、蓋章）與 PDF
//     整份   契約或 RFP 整份（依案件根目錄的 _文件索引.json 找檔；沒有索引就到 00_契約與保證金/契約文件 找 PDF）
//     截頁   依 _文件索引.json 的標記截取頁面（例如 RFP 的封面與目錄＋交付項目與期程）
//     合併   依檔案 ID 依序合併成一份 PDF（Word／ODT 先轉 PDF）
//     簽到表 （v3.3）依標題、日期、地點、出席單位做簽到表，存 .docx 與 PDF
//     前次附件（v3.3）複製同一案件最近一次已完成、指定用途調檔單裡的某個附件（例如簽主驗的附件1、附件5）
//     粘存單  （v3.4）複製最近一期付款的支出憑證粘存單，改年度、用途、金額（退保固金用）
//     來文附件（v3.4）從廠商來文取附件（保固金收據）
//   附件有「檔名」欄就用它當檔名（驗收會議資料），沒有就用「附件N-名稱」；「空白也產出」＝沒有填表指令也輸出書表
//   做完寫「已完成」、結果與輸出資料夾連結；網頁「簽主驗」小卡片讀這裡顯示。PDF 合併用 pdf-lib（從 cdnjs 載入）。

const FORM_TAB = '書表';
const FORM_HEAD = ['書表鍵', '階段路徑', '檔名', '檔案ID', '上傳時間', '偵測時間', '狀態', '結構', '備註'];
const FORM_MAX = 45000;
const ATT_TAB = '調檔';
const ATT_HEAD = ['申請時間', '案件', '案件連結', '用途', '輸出路徑', '調檔單', '狀態', '處理時間', '結果', '輸出資料夾'];
const INDEX_FILE = '_文件索引.json';
const PDFLIB_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';

/** 立刻掃描例稿資料夾裡的書表（不想等 24 小時時用；不送 Studio） */
function formScanNow() {
  const ctx = { t0: Date.now() };
  const res = tplList_(ctx);
  if (!res.complete) { Logger.log('⚠ 資料夾太大，這次沒掃完'); return; }
  formSync_(ctx, res);
}

/** 立刻處理待處理的調檔單 */
async function attachNow() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('自動執行正在跑，請稍後再試'); return; }
  try { await attachTick_(loadCtx_()); } finally { lock.releaseLock(); }
}

function bridgeTab_(name, head) {
  const ss = SpreadsheetApp.openById(CONFIG.bridgeSheetId);
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), head.length).setNumberFormat('@');
    writeHead_(sh, head);
    Logger.log('✔ 國網版試算表新增分頁「' + name + '」');
  }
  return sh;
}

const OWN_FORM_PATH = '承辦人自備（01_採購單位）';
function formSync_(ctx, res) {
  const sh = bridgeTab_(FORM_TAB, FORM_HEAD);
  const all = sh.getDataRange().getValues(), h = all[0].map(String), c = {};
  FORM_HEAD.forEach(function (k) { c[k] = h.indexOf(k); if (c[k] < 0) throw new Error('「' + FORM_TAB + '」分頁第一列找不到「' + k + '」欄'); });
  const width = h.length, data = all.slice(1).map(function (r) { return r.map(cellText_); });
  const set = function (i, cells) { Object.keys(cells).forEach(function (k) { sh.getRange(i + 2, c[k] + 1).setNumberFormat('@').setValue(cells[k]); data[i][c[k]] = cells[k]; }); };
  const add = function (o) { const row = []; for (let j = 0; j < width; j++) row.push(''); Object.keys(o).forEach(function (k) { row[c[k]] = o[k]; }); sh.getRange(data.length + 2, 1, 1, width).setNumberFormat('@').setValues([row]); data.push(row); };
  const cur = {};
  data.forEach(function (r, i) { if (r[c['狀態']] === '現行') cur[r[c['書表鍵']]] = i; });
  const files = res.others.filter(function (o) { return o.id && (o.ext === 'docx' || o.ext === 'xlsx') && String(o.name).indexOf('~$') !== 0; });
  // v4.2：承辦人自己補的空白書表：個人雲端硬碟「公文範本／01_採購單位」裡檔名「空白」開頭的 .docx／.xlsx（採購單位沒有提供的表，例如查驗紀錄）
  try {
    driveList_("'" + CONFIG.exampleProcFolderId + "' in parents and trashed = false", 'files(id,name,mimeType,modifiedTime)').forEach(function (f) {
      const m = String(f.name).match(/\.(docx|xlsx)$/i);
      if (!m || !/^空白/.test(f.name) || /[粘黏]存單/.test(f.name)) return;
      files.push({ path: OWN_FORM_PATH, name: f.name, id: f.id, ext: m[1].toLowerCase(), uploaded: f.modifiedTime ? Utilities.formatDate(new Date(f.modifiedTime), TZ, 'yyyy-MM-dd HH:mm:ss') : '' });
    });
  } catch (e) { Logger.log('⚠ 讀不到 01_採購單位 的自備空白書表：' + e.message); }
  const cnt = {};
  files.forEach(function (f) { f.key = f.path + SEP + tplIdPart_(f.name); cnt[f.key] = (cnt[f.key] || 0) + 1; });
  files.forEach(function (f) { if (cnt[f.key] > 1) f.key += SEP + f.name; });
  const seen = {}, now = nowStr_();
  let added = 0, removed = 0, failed = 0;
  files.forEach(function (f) {
    seen[f.key] = true;
    const i = cur[f.key];
    if (i !== undefined && data[i][c['檔案ID']] === f.id && data[i][c['上傳時間']] === f.uploaded) return;
    if (timeUp_(ctx)) return;
    let struct = '', note = '';
    try { struct = formStructure_(f.id, f.ext); if (struct.length > FORM_MAX) { struct = struct.slice(0, FORM_MAX); note = '結構太長，已截斷'; } }
    catch (e) { note = '抽結構失敗：' + e.message; failed++; }
    if (i !== undefined) set(i, { '狀態': '已取代' });
    add({ '書表鍵': f.key, '階段路徑': f.path, '檔名': f.name, '檔案ID': f.id, '上傳時間': f.uploaded, '偵測時間': now, '狀態': '現行', '結構': struct, '備註': note });
    added++;
  });
  Object.keys(cur).forEach(function (k) { if (!seen[k]) { set(cur[k], { '狀態': '已撤下', '備註': (String(k).indexOf(OWN_FORM_PATH) === 0 ? '01_採購單位裡已經沒有這份空白書表' : '採購單位資料夾裡已經沒有這份書表') + '（' + now + ' 發現）' }); removed++; } });
  Logger.log('書表掃描：共 ' + files.length + ' 份；新增或新版 ' + added + (failed ? '（抽結構失敗 ' + failed + '）' : '') + '、撤下 ' + removed);
}

/** docx／xlsx → 暫時的 Google 文件／試算表 → 結構 JSON 字串 */
function formStructure_(fileId, ext) {
  const tmp = toGoogle_(fileId, ext === 'xlsx' ? MimeType.GOOGLE_SHEETS : MimeType.GOOGLE_DOCS, DriveApp.getRootFolder().getId(), '履約書表轉檔暫存（可刪）');
  try {
    return JSON.stringify(ext === 'xlsx' ? sheetStruct_(SpreadsheetApp.openById(tmp)) : docStruct_(DocumentApp.openById(tmp).getBody()));
  } finally {
    try { DriveApp.getFileById(tmp).setTrashed(true); } catch (e) { }
  }
}

function toGoogle_(fileId, mime, parentId, name) {
  return Drive.Files.copy({ name: name, mimeType: mime, parents: [parentId] }, fileId, { supportsAllDrives: true }).id;
}

const clip_ = function (s) { return String(s == null ? '' : s).replace(/\r/g, '\n').slice(0, 300); };

/** 文件結構：段落 b{body 子元素序號}、表格 t{第幾個表格}，表格每一格的文字 */
function docStruct_(body) {
  const out = [], E = DocumentApp.ElementType;
  let t = 0;
  for (let i = 0; i < body.getNumChildren(); i++) {
    const el = body.getChild(i), ty = el.getType();
    if (ty === E.TABLE) {
      const tb = el.asTable(), rows = [];
      for (let r = 0; r < tb.getNumRows(); r++) {
        const row = tb.getRow(r), cells = [];
        for (let k = 0; k < row.getNumCells(); k++) cells.push(clip_(row.getCell(k).getText()));
        rows.push(cells);
      }
      out.push({ id: 't' + (t++), rows: rows });
    } else if (ty === E.PARAGRAPH || ty === E.LIST_ITEM) {
      const s = ty === E.PARAGRAPH ? el.asParagraph().getText() : el.asListItem().getText();
      if (String(s).trim()) out.push({ id: 'b' + i, text: clip_(s) });
    }
  }
  return { type: 'doc', blocks: out };
}

function a1_(r, c) { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s + r; }

/** 試算表結構：每個工作表有字的格子（A1 位址）與合併範圍 */
function sheetStruct_(ss) {
  return { type: 'sheet', sheets: ss.getSheets().map(function (sh) {
    const rg = sh.getDataRange(), v = rg.getDisplayValues(), cells = {};
    v.forEach(function (row, r) { row.forEach(function (x, k) { if (String(x).trim()) cells[a1_(r + 1, k + 1)] = clip_(x); }); });
    return { name: sh.getName(), cells: cells, merged: rg.getMergedRanges().map(function (m) { return m.getA1Notation(); }) };
  }) };
}

// ---------- 填表 ----------
// ops 每一項：{op, at, ...}
//   at：文件用 "b12"（段落）、"t0"（表格）、"t0.r2.c1"（表格的格子）；試算表用 "A4" 或 "工作表名稱!A4"
//   after   {label, text}  在格子裡的 label 後面接上 text（例如「二、廠商名稱：」後面接廠商名稱）
//   replace {find, text}   把格子裡第一個 find 換成 text（例如「○○○年○○月○○日」）
//   set     {text}         整格改成 text
//   check   {option}       把「□option」改成「■option」
//   rows    {from, rows}   文件表格：從第 from 列起依序填入 rows（二維陣列），空白列不夠就複製新增、用不完就刪掉；
//                          試算表：from 是起始格（例如 "A8"），依序寫入
function topTables_(body) {
  const out = [];
  for (let i = 0; i < body.getNumChildren(); i++) if (body.getChild(i).getType() === DocumentApp.ElementType.TABLE) out.push(body.getChild(i).asTable());
  return out;
}

function docTarget_(body, tables, at) {
  let m = String(at || '').match(/^b(\d+)$/);
  if (m) { const n = +m[1]; if (n >= body.getNumChildren()) return null; const el = body.getChild(n), E = DocumentApp.ElementType; return el.getType() === E.PARAGRAPH ? el.asParagraph() : el.getType() === E.LIST_ITEM ? el.asListItem() : null; }
  m = String(at || '').match(/^t(\d+)(?:\.r(\d+)(?:\.c(\d+))?)?$/);
  if (!m) return null;
  const tb = tables[+m[1]];
  if (!tb) return null;
  if (m[2] == null) return tb;
  if (+m[2] >= tb.getNumRows()) return null;
  const row = tb.getRow(+m[2]);
  if (m[3] == null) return row;
  return +m[3] < row.getNumCells() ? row.getCell(+m[3]) : null;
}

/** 插入文字：換行改成段內換行（\r），插在最後面時用 appendText（insertText 在文字結尾或遇到換行會出錯） */
function insText_(tx, at, text, notes, where) {
  const t = String(text).replace(/\r?\n/g, '\r');
  try {
    if (at >= tx.getText().length && tx.appendText) { const a = tx.getText().length; tx.appendText(t); return { at: a, len: t.length }; }
    tx.insertText(at, t); return { at: at, len: t.length };
  } catch (e) {
    try { tx.insertText(at, t.replace(/\r/g, ' ')); return { at: at, len: t.length }; }
    catch (e2) { notes.push(where + ' 插入文字失敗（' + e2.message + '），這一段請自己補'); }
  }
  return null;
}

// ---- v4.2d：填表後的字型、行距、段落縮排 ----
// Word 範本轉成 Google 文件後，範本的字型（標楷體）常常只記在原有的字上；程式新寫進去的字、新長出來的段落會變成預設字型與預設行距。
// 所以每個動作前先記下目標格子（或段落）原本的字型、字級、行距，寫完再套回去；整格改寫的大格子，依段落開頭套公文式縮排。
const SYMBOL_FONT_ = /wingdings|symbol|webdings/i;
function docParas_(el) {
  const E = DocumentApp.ElementType, t = el.getType();
  if (t === E.PARAGRAPH) return [el.asParagraph()];
  if (t === E.LIST_ITEM) return [el.asListItem()];
  const out = [];
  if (t === E.TABLE_CELL) for (let i = 0; i < el.getNumChildren(); i++) { const c = el.getChild(i), ct = c.getType(); if (ct === E.PARAGRAPH) out.push(c.asParagraph()); else if (ct === E.LIST_ITEM) out.push(c.asListItem()); }
  return out;
}
/** 第一個有字、不是符號字型的字的字型與字級 */
function docFontAt_(el) {
  try {
    const x = el.editAsText(), s = x.getText();
    for (let i = 0; i < s.length && i < 200; i++) {
      if (/\s/.test(s[i])) continue;
      const f = x.getFontFamily(i);
      if (f && SYMBOL_FONT_.test(f)) continue;
      return { f: f, s: x.getFontSize(i) };
    }
  } catch (e) { }
  return null;
}
/** 整份文件的底字：第一個表格裡第一個有字的格子，沒有就用第一段 */
function docBaseFont_(body, tables) {
  const tb = tables[0];
  if (tb) for (let r = 0; r < tb.getNumRows(); r++) for (let k = 0; k < tb.getRow(r).getNumCells(); k++) { const f = docFontAt_(tb.getRow(r).getCell(k)); if (f && (f.f || f.s)) return f; }
  for (let i = 0; i < body.getNumChildren(); i++) { const c = body.getChild(i); if (c.getType() === DocumentApp.ElementType.PARAGRAPH) { const f = docFontAt_(c); if (f && (f.f || f.s)) return f; } }
  return {};
}
function docLook_(el, base) {
  const ps = docParas_(el), p = ps[0], f = docFontAt_(el) || {};
  const look = { f: f.f || base.f || '標楷體', s: f.s || base.s || null, ls: null, sb: null, sa: null };
  if (p) { try { look.ls = p.getLineSpacing(); look.sb = p.getSpacingBefore(); look.sa = p.getSpacingAfter(); } catch (e) { } }
  return look;
}
/** 段落開頭判斷公文層級：一、→ 第1層；（一）→ 第2層；1. → 第3層；[標題]： → 標題；其他 → 一般段落（首行縮2字） */
function docLevel_(s) {
  const t = String(s).replace(/^[\s　]+/, '');
  if (!t) return 'blank';
  if (/^\[[^\]]*\][：:]/.test(t) || /^[■□☐]/.test(t)) return 'head';
  if (/^[一二三四五六七八九十]+、/.test(t)) return 1;
  if (/^[（(][一二三四五六七八九十]+[）)]/.test(t)) return 2;
  if (/^[0-9０-９]+[.．、]/.test(t)) return 3;
  return 'body';
}
function docRestyle_(el, look, wholeCell) {
  const em = look.s || 14;
  docParas_(el).forEach(function (p) {
    const x = p.editAsText(), s = x.getText();
    if (s.length) {
      // 整段套字型，但保留方框等符號字型
      docFontRuns_(x, 0, s.length - 1, look);
    }
    try {
      p.setLineSpacing(look.ls && look.ls < 1.5 ? look.ls : 1);
      p.setSpacingBefore(look.sb != null && look.sb < 6 ? look.sb : 0);
      p.setSpacingAfter(look.sa != null && look.sa < 6 ? look.sa : 0);
    } catch (e) { }
    if (!wholeCell) return;
    const lv = docLevel_(s);
    try {
      if (lv === 1) { p.setIndentStart(2 * em); p.setIndentFirstLine(0); }
      else if (lv === 2) { p.setIndentStart(3 * em); p.setIndentFirstLine(1 * em); }
      else if (lv === 3) { p.setIndentStart(4 * em); p.setIndentFirstLine(3 * em); }
      else if (lv === 'body') { p.setIndentStart(0); p.setIndentFirstLine(2 * em); }
      else { p.setIndentStart(0); p.setIndentFirstLine(0); }
    } catch (e) { }
  });
}
/** 只改插進去的那一段字的字型（取代、勾選、接在標題後面時用） */
function docStyleRange_(tx, from, len, look) {
  if (len <= 0) return;
  try {
    docFontRuns_(tx, from, Math.min(tx.getText().length, from + len) - 1, look);
  } catch (e) { }
}
/** 依文字屬性分段套字型（符號字型那一段不動） */
function docFontRuns_(x, from, to, look) {
  if (to < from) return;
  const idx = x.getTextAttributeIndices().filter(function (i) { return i > from && i <= to; });
  const starts = [from].concat(idx);
  starts.forEach(function (a, k) {
    const b = k + 1 < starts.length ? starts[k + 1] - 1 : to, f = x.getFontFamily(a);
    if (f && SYMBOL_FONT_.test(f)) return;
    x.setFontFamily(a, b, look.f);
    if (look.s) x.setFontSize(a, b, look.s);
  });
}

function textOp_(tx, op, notes, where) {
  const s = tx.getText();
  if (op.op === 'set') { tx.setText(String(op.text == null ? '' : op.text)); return; }
  if (op.op === 'after') {
    const i = s.indexOf(op.label);
    if (i < 0) { notes.push(where + ' 找不到「' + op.label + '」'); return; }
    return op.text ? insText_(tx, i + op.label.length, String(op.text), notes, where) : null;
  }
  if (op.op === 'replace' || op.op === 'check') {
    let find = op.find, rep = op.text == null ? '' : String(op.text), i = -1;
    if (op.op === 'check') {
      const cands = ['□' + op.option, '□ ' + op.option, '☐' + op.option];
      for (let k = 0; k < cands.length && i < 0; k++) { i = s.indexOf(cands[k]); find = cands[k]; }
      rep = '■' + find.slice(1);
    } else i = s.indexOf(find);
    if (i < 0) { notes.push(where + ' 找不到「' + (op.op === 'check' ? '□' + op.option : find) + '」'); return; }
    tx.deleteText(i, i + find.length - 1);
    return rep ? insText_(tx, i, rep, notes, where) : null;
  }
  notes.push(where + ' 不認得的動作「' + op.op + '」');
}

function blankRow_(row) {
  for (let k = 0; k < row.getNumCells(); k++) if (String(row.getCell(k).getText()).replace(/[\s　]/g, '')) return false;
  return true;
}

function docRows_(tb, op, notes) {
  const from = Math.max(0, Number(op.from) || 0), rows = Array.isArray(op.rows) ? op.rows : [];
  if (from >= tb.getNumRows()) { notes.push('表格沒有第 ' + from + ' 列'); return; }
  let r = from;
  while (r < tb.getNumRows() && blankRow_(tb.getRow(r))) r++;
  const blanks = r - from, tpl = tb.getRow(blanks ? from + blanks - 1 : from).copy();
  rows.forEach(function (vals, i) {
    if (i >= blanks) tb.insertTableRow(from + i, tpl.copy());
    const row = tb.getRow(from + i);
    (vals || []).forEach(function (v, k) { if (k < row.getNumCells()) row.getCell(k).editAsText().setText(String(v == null ? '' : v)); });
  });
  for (let k = blanks - rows.length; k > 0; k--) tb.removeRow(from + rows.length);
}

function sheetCell_(ss, at) {
  const m = String(at || '').match(/^(?:(.+)!)?([A-Z]{1,3}\d+)$/);
  if (!m) return null;
  const sh = m[1] ? ss.getSheetByName(m[1]) : ss.getSheets()[0];
  return sh ? sh.getRange(m[2]) : null;
}

/** 範本轉成 Google 檔放進輸出資料夾 → 依 ops 填 → 匯出 .docx／.xlsx 與 PDF；回傳 PDF blob */
function fillForm_(form, ops, name, folder, notes) {
  const isSheet = /\.xlsx$/i.test(form.name);
  const gid = toGoogle_(form.id, isSheet ? MimeType.GOOGLE_SHEETS : MimeType.GOOGLE_DOCS, folder.getId(), name);
  try {
    if (isSheet) {
      const ss = SpreadsheetApp.openById(gid);
      (ops || []).forEach(function (op) {
        if (op.op === 'rows') {
          const st = sheetCell_(ss, op.from), rows = (op.rows || []).map(function (r) { return (r || []).map(function (x) { return x == null ? '' : String(x); }); });
          if (!st || !rows.length) { notes.push('試算表寫入位置「' + op.from + '」不對'); return; }
          const w = Math.max.apply(null, rows.map(function (r) { return r.length; }));
          st.offset(0, 0, rows.length, w).setValues(rows.map(function (r) { while (r.length < w) r.push(''); return r; }));
          return;
        }
        const cell = sheetCell_(ss, op.at);
        if (!cell) { notes.push('找不到格子「' + op.at + '」'); return; }
        const box = { s: String(cell.getDisplayValue()) };
        const tx = { getText: function () { return box.s; }, setText: function (t) { box.s = t; }, insertText: function (i, t) { box.s = box.s.slice(0, i) + t + box.s.slice(i); }, deleteText: function (a, b) { box.s = box.s.slice(0, a) + box.s.slice(b + 1); } };
        textOp_(tx, op, notes, op.at);
        cell.setNumberFormat('@').setValue(box.s);
      });
      SpreadsheetApp.flush();
    } else {
      const doc = DocumentApp.openById(gid), body = doc.getBody(), tables = topTables_(body), base = docBaseFont_(body, tables);
      (ops || []).forEach(function (op) {
        const el = docTarget_(body, tables, op.at);
        if (!el) { notes.push('找不到「' + op.at + '」'); return; }
        if (op.op === 'rows') { if (el.getType() !== DocumentApp.ElementType.TABLE) { notes.push(op.at + ' 不是表格'); return; } docRows_(el, op, notes); return; }
        // v4.2d：寫入前記下原本的字型與行距，寫完套回去（新寫的字不會變成預設字型、預設行距）
        const look = docLook_(el, base), r = textOp_(el.editAsText(), op, notes, op.at);
        try {
          if (op.op === 'set') docRestyle_(el, look, el.getType() === DocumentApp.ElementType.TABLE_CELL && /\n/.test(String(op.text || '')));
          else if (r && r.len) docStyleRange_(el.editAsText(), r.at, r.len, look);
        } catch (e) { notes.push(op.at + ' 套字型失敗：' + e.message); }
      });
      // v3.3.1：範本用黃底標「要填的地方」，填完的檔案不留黃底（段落與表格每一格都清掉文字底色）
      clearHighlight_(body);
      doc.saveAndClose();
    }
    const fmt = isSheet ? 'xlsx' : 'docx', url = 'https://docs.google.com/' + (isSheet ? 'spreadsheets' : 'document') + '/d/' + gid + '/export?format=' + fmt;
    const res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() === 200) folder.createFile(res.getBlob().setName(name + '.' + fmt));
    else notes.push(name + ' 匯出 .' + fmt + ' 失敗（' + res.getResponseCode() + '），只產出 PDF');
    return DriveApp.getFileById(gid).getAs(MimeType.PDF);
  } finally {
    try { DriveApp.getFileById(gid).setTrashed(true); } catch (e) { }
  }
}

function clearHighlight_(el) {
  const E = DocumentApp.ElementType, A = {};
  A[DocumentApp.Attribute.BACKGROUND_COLOR] = null;
  const walk = function (x) {
    const t = x.getType();
    if (t === E.TEXT) { if (x.asText().getText().length) x.asText().setAttributes(A); return; }
    if (typeof x.getNumChildren === 'function') for (let i = 0; i < x.getNumChildren(); i++) walk(x.getChild(i));
  };
  try { walk(el); } catch (e) { Logger.log('清除黃底失敗（不影響填表）：' + e.message); }
}

// ---------- PDF ----------
let PDFLIB_ = null;
function pdfLib_() {
  if (PDFLIB_) return PDFLIB_;
  if (typeof globalThis.setTimeout !== 'function') globalThis.setTimeout = function (f, t) { Utilities.sleep(t || 0); return f(); };
  const src = UrlFetchApp.fetch(PDFLIB_URL).getContentText();
  (0, eval)(src);
  PDFLIB_ = globalThis.PDFLib;
  if (!PDFLIB_) throw new Error('載入 pdf-lib 失敗');
  return PDFLIB_;
}

/** 任何檔案 → PDF blob（PDF 直接用；Google 檔匯出；Word／ODT／Excel 先轉 Google 檔再匯出） */
function pdfBlobOf_(fileId) {
  const f = Drive.Files.get(fileId, { fields: 'id,name,mimeType,trashed', supportsAllDrives: true });
  if (f.trashed) throw new Error('「' + f.name + '」在垃圾桶裡');
  if (f.mimeType === 'application/pdf') return DriveApp.getFileById(fileId).getBlob();
  if (f.mimeType.indexOf('application/vnd.google-apps') === 0) return DriveApp.getFileById(fileId).getAs(MimeType.PDF);
  const tmp = toGoogle_(fileId, /sheet|excel/.test(f.mimeType) ? MimeType.GOOGLE_SHEETS : MimeType.GOOGLE_DOCS, DriveApp.getRootFolder().getId(), '履約附件轉檔暫存（可刪）');
  try { return DriveApp.getFileById(tmp).getAs(MimeType.PDF); }
  finally { try { DriveApp.getFileById(tmp).setTrashed(true); } catch (e) { } }
}

/** parts：[{blob, pages: null 或 [0 起算頁序]}] → 合併 PDF blob */
async function mergePdf_(parts, name) {
  const L = pdfLib_(), out = await L.PDFDocument.create();
  for (let i = 0; i < parts.length; i++) {
    const src = await L.PDFDocument.load(new Uint8Array(parts[i].blob.getBytes()), { ignoreEncryption: true });
    const n = src.getPageCount(), idx = (parts[i].pages || Array.from({ length: n }, function (_, k) { return k; })).filter(function (k) { return k >= 0 && k < n; });
    const pages = await out.copyPages(src, idx);
    pages.forEach(function (p) { out.addPage(p); });
  }
  const bytes = await out.save();
  return Utilities.newBlob(Array.from(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length)), MimeType.PDF, name);
}

/** 「6-7,12」→ [5,6,11] */
function pageList_(s) {
  const out = [];
  String(s || '').split(/[,，、]/).forEach(function (p) {
    const m = p.match(/(\d+)\s*(?:[-~～－至]\s*(\d+))?/);
    if (!m) return;
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) if (out.indexOf(k - 1) < 0) out.push(k - 1);
  });
  return out;
}

// ---------- 契約、RFP ----------
function caseRoot_(ctx, caseUrl) {
  const p = pid_(caseUrl);
  const r = ctx.regSheet.getDataRange().getValues().slice(1).filter(function (r) { return pid_(r[3]) === p && r[4] === ROOT_PATH; })[0];
  return r ? String(r[1]) : '';
}

function docIndex_(rootId) {
  const fs = driveList_("'" + rootId + "' in parents and name = '" + INDEX_FILE + "' and trashed = false", 'files(id)');
  if (!fs.length) return null;
  try { return JSON.parse(DriveApp.getFileById(fs[0].id).getBlob().getDataAsString('UTF-8')); } catch (e) { return null; }
}

/** kind：「契約」或「RFP」；回傳 {id, doc}（doc 是文件索引裡這份的資料，沒有索引就是 null） */
function findDocFile_(ctx, rootId, idx, kind) {
  const docs = (idx && idx['文件']) || [];
  const d = docs.filter(function (x) { return x['類別'] === kind && x['格式'] === 'pdf'; })[0] || docs.filter(function (x) { return x['類別'] === kind; })[0] || null;
  if (d && d['路徑']) {
    const p = String(d['路徑']).split('/'), fn = p.pop(), dir = resolvePath_(ctx, rootId, p.join('/'));
    if (dir) {
      const f = driveList_("'" + dir + "' in parents and trashed = false", 'files(id,name)').filter(function (x) { return x.name === fn; })[0];
      if (f) return { id: f.id, doc: d };
    }
  }
  const dir = resolvePath_(ctx, rootId, '00_契約與保證金/契約文件');
  if (!dir) return null;
  const isRfp = /需求|RFP|徵求|說明文件|規格/i;
  const fs = driveList_("'" + dir + "' in parents and trashed = false", 'files(id,name)').filter(function (x) {
    return /\.pdf$/i.test(x.name) && (kind === 'RFP' ? isRfp.test(x.name) : /契約/.test(x.name) && !isRfp.test(x.name));
  });
  return fs.length ? { id: fs[0].id, doc: d } : null;
}

// ---------- 調檔單 ----------
async function attachTick_(ctx) {
  let sh;
  try { sh = bridgeTab_(ATT_TAB, ATT_HEAD); } catch (e) { Logger.log('⚠ 打不開「' + ATT_TAB + '」分頁：' + e.message); return; }
  if (sh.getLastRow() < 2) return;
  const data = sh.getDataRange().getValues(), h = data[0].map(function (x) { return String(x).trim(); }), c = {};
  ATT_HEAD.forEach(function (k) { c[k] = h.indexOf(k); });
  if (c['調檔單'] < 0 || c['狀態'] < 0) { Logger.log('⚠ 「' + ATT_TAB + '」分頁第一列的欄名被改掉了'); return; }
  for (let i = 1; i < data.length; i++) {
    const st = String(data[i][c['狀態']] || '').trim();
    if ((st && st !== '待處理') || !String(data[i][c['調檔單']] || '').trim()) continue;
    if (timeUp_(ctx)) return;
    const put = function (status, result, url) {
      sh.getRange(i + 1, c['狀態'] + 1).setValue(status);
      if (c['處理時間'] >= 0) sh.getRange(i + 1, c['處理時間'] + 1).setValue(nowStr_());
      if (result != null && c['結果'] >= 0) sh.getRange(i + 1, c['結果'] + 1).setValue(String(result).slice(0, 45000));
      if (url && c['輸出資料夾'] >= 0) sh.getRange(i + 1, c['輸出資料夾'] + 1).setValue(url);
    };
    put('處理中', '');
    SpreadsheetApp.flush();
    try {
      const r = await attachMake_(ctx, JSON.parse(String(data[i][c['調檔單']])));
      put('已完成', r.msg, r.url);
      Logger.log('✔ 調檔單「' + data[i][c['案件']] + '／' + data[i][c['用途']] + '」完成：' + r.url);
    } catch (e) {
      put('失敗', '公務端製作附件失敗：' + e.message + '（修好後把狀態改回「待處理」會重做）');
      Logger.log('⚠ 調檔單失敗：' + e.message);
    }
    return; // 一輪只做一張，避免超過執行時間
  }
}

function formRow_(att) {
  const sh = SpreadsheetApp.openById(CONFIG.bridgeSheetId).getSheetByName(FORM_TAB);
  if (!sh) return null;
  const all = sh.getDataRange().getValues(), h = all[0].map(String), col = function (k) { return h.indexOf(k); };
  const rows = all.slice(1).map(function (r) { return { key: cellText_(r[col('書表鍵')]), id: cellText_(r[col('檔案ID')]), name: cellText_(r[col('檔名')]), status: cellText_(r[col('狀態')]) }; });
  return rows.filter(function (r) { return r.status === '現行' && (r.key === att['書表鍵'] || (att['書表檔案ID'] && r.id === att['書表檔案ID'])); }).pop()
    || rows.filter(function (r) { return att['書表檔案ID'] && r.id === att['書表檔案ID']; }).pop() || null;
}

async function attachMake_(ctx, job) {
  const rootId = caseRoot_(ctx, job['案件連結']);
  if (!rootId) throw new Error('這個案件的資料夾還沒有登記（案件資料夾要放在委外案總資料夾底下，並有履約助手資料夾對照.json）');
  const parent = resolvePath_(ctx, rootId, job['輸出路徑'] || '') || rootId;
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmm').replace(/^(\d{4})/, function (y) { return String(+y - 1911); });
  const folder = DriveApp.getFolderById(parent).createFolder((job['用途'] || '公文') + '附件_' + stamp);
  const idx = docIndex_(rootId), lines = [], warn = [];
  // v3.5：「交付文件」用過的檔不再給下一個附件；這張單最後一個「交付文件」附件對不到名稱時收下剩下的檔
  const used = {}, delivs = (job['附件'] || []).filter(function (a) { return a['動作'] === '交付文件'; });
  for (const att of (job['附件'] || [])) {
    // v3.3：可以指定檔名（驗收會議資料不是公文附件，例如「驗收紀錄(草稿)」「驗收會議簽到表」）
    const name = safeName_(att['檔名'] || (attLab_(att['編號']) + '-' + att['名稱'])), notes = [], parts = [];
    try {
      if (att['動作'] === '前次附件') {
        // v3.3.1：先找輸出路徑資料夾（第N期款驗收付款）裡承辦人放的蓋章掃描檔，例如「附件1-採購案件契約變更檢核表(印).pdf」
        const own = att['關鍵字'] ? copyOwn_(parent, att['來源'] || '', att['關鍵字'], name, folder) : 0;
        const n = own || copyPrev_(job['案件連結'], att['用途'] || '簽主驗', att['來源'] || '', name, folder);
        if (own) lines.push('✔ ' + name + '（用付款資料夾裡的蓋章檔，' + own + ' 個檔）');
        else if (n) lines.push('✔ ' + name + '（沿用' + (att['用途'] || '簽主驗') + '調檔單產出的' + att['來源'] + '，未蓋章，' + n + ' 個檔）');
        else { lines.push('✕ ' + name + '：找不到已完成的' + (att['用途'] || '簽主驗') + '調檔單裡的「' + att['來源'] + '-」檔案（請先完成簽主驗的附件製作，或自己附）'); warn.push(name); }
        continue;
      }
      if (att['動作'] === '交付文件') {
        const n = delivCopy_(ctx, att, name, folder, notes, used, att === delivs[delivs.length - 1], delivs.length === 1);
        if (n) lines.push('✔ ' + name + '（' + n + ' 個檔）' + (notes.length ? '：' + notes.join('；') : ''));
        else lines.push('✕ ' + name + '：' + (notes.join('；') || '沒有找到檔案') + '，請自己附');
        if (!n || notes.length) warn.push(name);
        continue;
      }
      if (att['動作'] === '簽到表') parts.push({ blob: signSheet_(att['簽到表'] || {}, name, folder, notes), pages: null });
      // v4：網頁 AI 寫好內容的文件（例如審查意見表）
      if (att['動作'] === '新製作') parts.push({ blob: makeDoc_(att['內容'] || {}, name, folder, notes), pages: null });
      // v3.4：退保固金的支出憑證粘存單、保固金收據
      if (att['動作'] === '粘存單') { const b = stubMake_(rootId, att['粘存單'] || {}, name, folder, notes); if (b) parts.push({ blob: b, pages: null }); }
      if (att['動作'] === '來文附件') (await receiptParts_(att, notes)).forEach(function (p) { parts.push(p); });
      if (att['動作'] === '填表' && (att['ops'] || att['空白也產出'])) {
        const form = formRow_(att);
        if (!form) notes.push('國網版試算表「書表」找不到這份書表（' + (att['書表鍵'] || '') + '），沒有填表');
        else parts.push({ blob: fillForm_(form, att['ops'] || [], name, folder, notes), pages: null });
      }
      if (att['動作'] === '整份' || att['動作'] === '截頁') {
        const hit = findDocFile_(ctx, rootId, idx, att['文件']);
        if (!hit) notes.push('找不到' + att['文件'] + '的 PDF（文件索引沒有路徑，00_契約與保證金/契約文件 裡也沒有）');
        else {
          let pages = null;
          if (att['動作'] === '截頁') {
            const marks = (hit.doc && hit.doc['標記']) || [];
            pages = [];
            (att['標記'] || []).forEach(function (grp) {
              const kws = [].concat(grp);
              const m = marks.filter(function (x) { return x['頁'] && kws.some(function (w) { return String(x['名稱']).indexOf(w) >= 0; }); });
              if (!m.length) { notes.push('文件索引沒有「' + kws.join('／') + '」的頁碼'); return; }
              m.forEach(function (x) { pageList_(x['頁']).forEach(function (p) { if (pages.indexOf(p) < 0) pages.push(p); }); });
            });
            pages.sort(function (a, b) { return a - b; });
            if (!pages.length) { pages = null; notes.push('沒有可截取的頁碼，改附整份，請自己截'); }
          }
          parts.push({ blob: pdfBlobOf_(hit.id), pages: pages });
        }
      }
      [].concat(att['檔案'] || [], att['合併'] || []).forEach(function (f) {
        try { parts.push({ blob: pdfBlobOf_(f.id), pages: null }); }
        catch (e) { notes.push('「' + (f['說明'] || f.id) + '」讀不到：' + e.message); }
      });
      if (parts.length) {
        const blob = parts.length === 1 && !parts[0].pages ? parts[0].blob.setName(name + '.pdf') : await mergePdf_(parts, name + '.pdf');
        folder.createFile(blob.setName(name + '.pdf'));
        lines.push('✔ ' + name + '（' + parts.length + ' 份）' + (notes.length ? '：' + notes.join('；') : ''));
      } else lines.push('✕ ' + name + '：沒有產出' + (notes.length ? '（' + notes.join('；') + '）' : ''));
      if (notes.length) warn.push(name);
    } catch (e) {
      lines.push('✕ ' + name + '：' + e.message);
      warn.push(name);
    }
  }
  (job['缺件'] || []).forEach(function (m) { lines.push('（缺）' + m); });
  // 網址後面帶資料夾名稱，網頁才能顯示完整的資料夾名（個人帳號看不到公務端雲端硬碟）
  return { url: folder.getUrl() + '#' + encodeURIComponent(folder.getName()), msg: lines.join('\n') };
}

// ---------- v4.1：承辦人自己補的附件 ----------
const OWN_TAB = '自己補的附件';
const OWN_HEAD = ['登記時間', '案件', '案件連結', '調檔申請時間', '附件編號', '附件名稱', '檔名', '檔案ID'];

/** 立刻登記承辦人自己補的附件（不想等 10 分鐘時用） */
function ownAttNow() { ownAttTick_(loadCtx_()); }

/** v4.1：附件編號 → 檔名開頭。「3」→「附件3」；簽稿併陳時函的附件「函1」「函附件1」「函附件」→「函附件1」 */
function attLab_(no) {
  const s = String(no == null ? '' : no).trim();
  if (/^函/.test(s)) return '函附件' + ((s.match(/\d+/) || ['1'])[0]);
  return '附件' + s;
}

/** 比對鍵：「附件３-…」「附件 3」→ "3"；「函附件1-…」→ "函1" */
function attNo_(x) {
  const m = String(x).match(/(函)?附件\s*([0-9０-９]+)/);
  return m ? (m[1] ? '函' : '') + String(+m[2].replace(/[０-９]/g, function (d) { return String(d.charCodeAt(0) - 0xFF10); })) : '';
}

function ownAttTick_(ctx) {
  try {
    const ash = SpreadsheetApp.openById(CONFIG.bridgeSheetId).getSheetByName(ATT_TAB);
    if (!ash || ash.getLastRow() < 2) return;
    const data = ash.getDataRange().getValues(), h = data[0].map(function (x) { return String(x).trim(); }), c = {};
    ATT_HEAD.forEach(function (k) { c[k] = h.indexOf(k); });
    if (c['調檔單'] < 0 || c['輸出資料夾'] < 0) return;
    const sh = bridgeTab_(OWN_TAB, OWN_HEAD), oh = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), oc = {};
    OWN_HEAD.forEach(function (k) { oc[k] = oh.indexOf(k); if (oc[k] < 0) throw new Error('「' + OWN_TAB + '」分頁第一列找不到「' + k + '」欄'); });
    const have = {};
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, oh.length).getValues().forEach(function (r) { have[cellText_(r[oc['檔案ID']])] = 1; });
    const limit = Date.now() - 120 * 864e5, rows = [];
    for (let i = 1; i < data.length; i++) {
      if (timeUp_(ctx)) break;
      const r = data[i].map(cellText_);
      if (r[c['狀態']] !== '已完成') continue;
      const at = r[c['申請時間']], t = Date.parse(String(at).replace(' ', 'T') + ':00+08:00');
      if (!t || t < limit) continue;
      const fid = (String(r[c['輸出資料夾']]).match(/folders\/([\w-]+)/) || [])[1];
      if (!fid) continue;
      let job = {};
      try { job = JSON.parse(r[c['調檔單']]); } catch (e) { continue; }
      // 要承辦人自己補的附件：缺件，加上結果裡打 ✕ 的
      const want = {};
      (job['附件'] || []).forEach(function (a) { want['n' + attNo_(attLab_(a['編號']))] = { name: a['名稱'] || a['檔名'] || '', on: false }; });
      (job['缺件'] || []).forEach(function (m) {
        // 舊網頁寫成「附件函附件-…」，一律當「函附件1-…」
        m = String(m).replace(/^附件函(附件)?/, '函附件').replace(/^函附件(?!\s*[0-9０-９])/, '函附件1');
        const n = attNo_(m);
        if (n) want['n' + n] = { name: (String(m).match(/附件\s*[0-9０-９]*\s*[-－]\s*([^：:]+)/) || [])[1] || (want['n' + n] || {}).name || '', on: true };
      });
      String(r[c['結果']] || '').split('\n').forEach(function (l) { if (/^\s*✕/.test(l)) { const n = attNo_(l); if (n && want['n' + n]) want['n' + n].on = true; } });
      if (!Object.keys(want).some(function (k) { return want[k].on; })) continue;
      let it;
      try { it = DriveApp.getFolderById(fid).getFiles(); } catch (e) { continue; }
      while (it.hasNext()) {
        const f = it.next();
        if (!/^(函)?附件\s*[0-9０-９]+\s*[-－_]/.test(f.getName())) continue;
        const n = attNo_(f.getName()), w = want['n' + n];
        if (!w || !w.on || have[f.getId()]) continue;
        have[f.getId()] = 1;
        rows.push({ '登記時間': nowStr_(), '案件': r[c['案件']], '案件連結': r[c['案件連結']], '調檔申請時間': at, '附件編號': n, '附件名稱': String(w.name).trim(), '檔名': f.getName(), '檔案ID': f.getId() });
      }
    }
    if (!rows.length) return;
    const width = oh.length, vals = rows.map(function (o) { const row = []; for (let j = 0; j < width; j++) row.push(''); OWN_HEAD.forEach(function (k) { row[oc[k]] = String(o[k] || ''); }); return row; });
    sh.getRange(sh.getLastRow() + 1, 1, vals.length, width).setNumberFormat('@').setValues(vals);
    rows.forEach(function (o) { Logger.log('✔ 登記自己補的附件：' + o['案件'] + '「' + o['附件名稱'] + '」← ' + o['檔名']); });
  } catch (e) { Logger.log('⚠ 登記自己補的附件失敗：' + e.message); }
}

function safeName_(s) { return String(s || '').replace(/[\\/:*?"<>|]/g, '＿').slice(0, 120); }

/** v3.3「前次附件」：同一案件最近一次已完成、用途相同的調檔單，從它的輸出資料夾複製檔名以「來源-」開頭的檔案（.docx／.xlsx／.pdf 都複製），回傳複製幾個 */
function copyPrev_(caseUrl, use, src, name, folder) {
  if (!src) return 0;
  const sh = SpreadsheetApp.openById(CONFIG.bridgeSheetId).getSheetByName(ATT_TAB);
  if (!sh) return 0;
  const all = sh.getDataRange().getValues(), h = all[0].map(function (x) { return String(x).trim(); }), col = function (k) { return h.indexOf(k); };
  const p = pid_(caseUrl);
  const rows = all.slice(1).filter(function (r) { return pid_(r[col('案件連結')]) === p && String(r[col('用途')]).trim() === use && String(r[col('狀態')]).trim() === '已完成' && String(r[col('輸出資料夾')] || '').trim(); });
  for (let i = rows.length - 1; i >= 0; i--) {
    const m = String(rows[i][col('輸出資料夾')]).match(/folders\/([\w-]+)/);
    if (!m) continue;
    let dir;
    try { dir = DriveApp.getFolderById(m[1]); } catch (e) { continue; }
    const it = dir.getFiles(), hits = [];
    while (it.hasNext()) { const f = it.next(); if (!f.isTrashed() && f.getName().indexOf(src + '-') === 0) hits.push(f); }
    if (!hits.length) continue;
    hits.forEach(function (f) { const ext = (f.getName().match(/\.[A-Za-z0-9]{1,5}$/) || [''])[0]; f.makeCopy(name + ext, folder); });
    return hits.length;
  }
  return 0;
}

/** v3.3.1：資料夾第一層、檔名以「src-」開頭且含關鍵字的檔案（承辦人放的蓋章掃描檔）；有 PDF 就只複製 PDF，回傳複製幾個 */
function copyOwn_(dirId, src, kw, name, folder) {
  if (!dirId || !src) return 0;
  let dir;
  try { dir = DriveApp.getFolderById(dirId); } catch (e) { return 0; }
  const it = dir.getFiles(), hits = [];
  while (it.hasNext()) { const f = it.next(); const n = f.getName(); if (!f.isTrashed() && n.indexOf(src + '-') === 0 && n.indexOf(kw) >= 0) hits.push(f); }
  const pdf = hits.filter(function (f) { return /\.pdf$/i.test(f.getName()); }), use = pdf.length ? pdf : hits;
  use.forEach(function (f, i) { const ext = (f.getName().match(/\.[A-Za-z0-9]{1,5}$/) || [''])[0]; f.makeCopy(name + (use.length > 1 ? '_' + (i + 1) : '') + ext, folder); });
  return use.length;
}

/** v3.5「交付文件」：廠商來文所在資料夾（含下一層子資料夾，不含本程式的附件輸出資料夾）裡，除了公文以外的檔＝廠商交付的成果。
 *  已經判讀為進度公文的檔、同一張調檔單用過的檔不算；有和來文同一天（檔名開頭民國日期相同）的檔就只看那些，避免拿到前一次繳交的檔。
 *  依附件名稱挑檔（去掉日期、「附件N」、標點後互相包含，或最長共同字串 ≥ 4 字）。這張單只有一個交付文件附件、或這是最後一個而對不到名稱時，收下剩下的檔。
 *  檔案原樣複製（不轉 PDF、不合併，避免大檔超過執行時間），回傳複製幾個 */
function delivCopy_(ctx, att, name, folder, notes, used, last, only) {
  const L = att['來文'];
  if (!L || !L.id) { notes.push('沒有廠商來文'); return 0; }
  let f;
  try { f = Drive.Files.get(L.id, { fields: 'id,name,parents', supportsAllDrives: true }); }
  catch (e) { notes.push('讀不到來文：' + e.message); return 0; }
  const par = (f.parents || [])[0];
  if (!par) { notes.push('找不到來文所在的資料夾'); return 0; }
  const isDoc = {};
  (ctx.logData || []).forEach(function (r) { if (r[1] && String(r[7]) === '已判讀') isDoc[String(r[1])] = true; });
  let files = [];
  const q = function (id) { return driveList_("'" + id + "' in parents and trashed = false", 'files(id,name,mimeType)'); };
  q(par).forEach(function (x) {
    if (x.mimeType !== FOLDER_MIME) { files.push(x); return; }
    if (!/附件_\d{7}_\d{4}$/.test(x.name)) q(x.id).forEach(function (y) { if (y.mimeType !== FOLDER_MIME) files.push(y); });
  });
  files = files.filter(function (x) {
    return x.id !== f.id && !isDoc[x.id] && !used[x.id] && x.name.indexOf('_資料夾說明') !== 0 && x.name.indexOf('~$') !== 0 && !/\.(txt|ini|lnk|url)$/i.test(x.name);
  });
  const day = (String(f.name).match(/^\d{6,7}/) || [''])[0];
  if (day) { const same = files.filter(function (x) { return x.name.indexOf(day) === 0; }); if (same.length) files = same; }
  if (!files.length) { notes.push('來文所在資料夾找不到廠商交付的檔案'); return 0; }
  const kw = String(att['關鍵字'] || att['名稱'] || '');
  let hit = files.filter(function (x) { return nameLike_(x.name, kw); });
  if (!hit.length && (only || last)) {
    hit = files;
    if (!only) notes.push('檔名對不到「' + kw + '」，放入資料夾裡剩下的 ' + files.length + ' 個檔，請確認');
  }
  if (!hit.length) { notes.push('來文資料夾裡沒有檔名像「' + kw + '」的檔'); return 0; }
  hit.forEach(function (x, i) {
    used[x.id] = true;
    const ext = (x.name.match(/\.[A-Za-z0-9]{1,5}$/) || [''])[0];
    DriveApp.getFileById(x.id).makeCopy(name + (hit.length > 1 ? '_' + (i + 1) : '') + ext, folder);
  });
  return hit.length;
}

function nameLike_(file, kw) {
  const n = function (s) {
    return String(s || '').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/^\d{6,7}/, '').replace(/附件\s*[0-9０-９\-－]*/g, '')
      .replace(/[\s　_\-－–—()（）【】「」『』〈〉《》,，、。.:：;；]/g, '').replace(/臺/g, '台');
  };
  const a = n(file), b = n(kw);
  if (!a || !b) return false;
  if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return true;
  let best = 0;
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    let k = 0;
    while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) k++;
    if (k > best) best = k;
  }
  return best >= 4;
}

/** v3.4：案件資料夾裡最近修改、可以編輯的「…粘存單」（Word／Google 文件／ODT；掃描的 PDF 不算），沒有就回傳 null */
function stubFind_(rootId) {
  const ok = /wordprocessingml|msword|google-apps\.document|opendocument\.text/, found = [];
  const walk = function (id, depth) {
    if (depth > 6) return;
    driveList_("'" + id + "' in parents and trashed = false", 'files(id,name,mimeType,modifiedTime)').forEach(function (f) {
      if (f.mimeType === FOLDER_MIME) walk(f.id, depth + 1);
      else if (/[粘黏]存單/.test(String(f.name)) && ok.test(f.mimeType) && String(f.name).indexOf('~$') !== 0) found.push(f);
    });
  };
  walk(rootId, 0);
  found.sort(function (a, b) { return String(b.modifiedTime).localeCompare(String(a.modifiedTime)); });
  return found[0] || null;
}

/** v3.4「粘存單」：複製最近一期付款的粘存單（受款人、金融機構、帳號沿用），改所屬年度、用途說明、金額數字格、匯款金額、合計，
 *  分批(期)付款表的金額清空；找不到之前的粘存單，就用「書表」分頁裡檔名有「粘存單」的範本（受款人留空）。
 *  d＝{所屬年度, 用途說明, 金額}；存 .docx 到輸出資料夾，回傳 PDF blob */
function stubMake_(rootId, d, name, folder, notes) {
  let src = stubFind_(rootId);
  if (!src) {
    const sh = SpreadsheetApp.openById(CONFIG.bridgeSheetId).getSheetByName(FORM_TAB);
    if (sh) {
      const all = sh.getDataRange().getValues(), h = all[0].map(String), ci = function (k) { return h.indexOf(k); };
      const r = all.slice(1).filter(function (x) { return cellText_(x[ci('狀態')]) === '現行' && /[粘黏]存單/.test(cellText_(x[ci('檔名')])) && /\.docx$/i.test(cellText_(x[ci('檔名')])); }).pop();
      if (r) src = { id: cellText_(r[ci('檔案ID')]), name: cellText_(r[ci('檔名')]), mimeType: 'docx' };
    }
    // v4.2：承辦人自己放的空白粘存單：個人雲端硬碟「公文範本」底下 01_採購單位、02_履約助手公文範例 裡檔名有「粘存單／黏存單」的 Word（有「空白」的優先，有「範例」的不用）
    if (!src) {
      try {
        const ok = /wordprocessingml|msword|google-apps\.document/;
        const L = driveList_("('" + CONFIG.exampleMineFolderId + "' in parents or '" + CONFIG.exampleProcFolderId + "' in parents) and trashed = false", 'files(id,name,mimeType,modifiedTime)')
          .filter(function (f) { return /[粘黏]存單/.test(f.name) && !/範例|_附件\s*[0-9０-９]/.test(f.name) && ok.test(f.mimeType) && String(f.name).indexOf('~$') !== 0; })
          .sort(function (a, b) { return (/空白/.test(b.name) - /空白/.test(a.name)) || String(b.modifiedTime).localeCompare(String(a.modifiedTime)); });
        if (L.length) src = L[0];
      } catch (e) { notes.push('讀不到公文範本資料夾找空白粘存單：' + e.message); }
    }
    if (!src) { notes.push('找不到粘存單範本：案件資料夾裡沒有之前的粘存單（Word 檔），「公文範本」的 01_採購單位、02_履約助手公文範例 裡也沒有空白粘存單，請自己做'); return null; }
    notes.push('案件資料夾裡沒有之前的粘存單，改用空白範本「' + src.name + '」' + (d['受款人資訊'] ? '' : '，受款人、金融機構、帳號請自己填'));
  }
  const gid = src.mimeType === 'application/vnd.google-apps.document'
    ? Drive.Files.copy({ name: name, parents: [folder.getId()] }, src.id, { supportsAllDrives: true }).id
    : toGoogle_(src.id, MimeType.GOOGLE_DOCS, folder.getId(), name);
  try {
    const doc = DocumentApp.openById(gid), body = doc.getBody();
    const N = function (s) { return String(s || '').replace(/[\s　]/g, ''); };
    const amt = Math.round(Number(d['金額']) || 0), fmt = amt ? amt.toLocaleString('en-US') : '', did = { use: 0, digit: 0, pay: 0 };
    // 分批(期)付款表的五個數字
    let sp = null;
    const B = d['分批'] || {}, tot = Math.round(Number(B['應付總額']) || 0), prev = Math.round(Number(B['截至上次已付金額']) || 0);
    if (amt && tot && B['截至上次已付金額'] != null && prev + amt <= tot) {
      sp = { '應付總額': tot, '截至上次已付金額': prev, '本次付款金額': amt, '已付金額': prev + amt, '未付金額': tot - prev - amt };
    } else if (d['分批']) notes.push('分批(期)付款表的金額對不起來（契約總價、已付、本次），請自己填');
    did.split = 0;
    const digitDbg = [];
    notes.push('（公務端 v4.4）');
    if (d['所屬年度']) body.replaceText('所屬年度[：:][ 　]*[0-9]*', '所屬年度：' + d['所屬年度']);
    // 說明欄「第○次付款」；沿用上一期時，科目列結尾的「支應○萬元」改成這次的金額
    if (B['第幾次']) body.replaceText('第[ 　0-9]*次付款', '第' + B['第幾次'] + '次付款');
    // 工作計畫與用途別科目：照網頁送來的「科目」（取自案件這一期的經費科目，來源是經費分析表）填，不沿用上一期；
    // 沒送科目才沿用原檔，只把結尾的「支應○萬元」改成這次的金額
    const fund = String(d['科目'] || '').trim();
    did.fund = 0;
    // 金額寫法：1234000 →「123萬4,000元」、2570000 →「257萬元」
    const wan = function (v) { const w = Math.floor(v / 10000), r = v % 10000; return (w ? w + '萬' : '') + (r ? r.toLocaleString('en-US') : '') + '元'; };
    if (!fund && amt) body.replaceText('支應[0-9,.萬]+元', '支應' + wan(amt));
    const ym = (d['所屬年度'] || String(new Date().getFullYear() - 1911)) + '年度' + (+Utilities.formatDate(new Date(), TZ, 'M')) + '月份';
    const tables = [];
    let hit = null;
    while ((hit = body.findElement(DocumentApp.ElementType.TABLE, hit))) tables.push(hit.getElement().asTable());
    // v4.2c：Word 轉成 Google 文件後，橫向合併的格子會多出「被併掉」的隱藏格（例如「佰」「用途說明」都跨兩欄），
    // 所以先挑出看得到的格子再找標題；寫入時沿用原本的字型（空格子就用同一列標題格的字型，再不行用標楷體）
    const visOf = function (row) {
      const out = []; let skip = 0;
      for (let k = 0; k < row.getNumCells(); k++) {
        if (skip > 0) { skip--; continue; }
        let span = 1; try { span = row.getCell(k).getColSpan(); } catch (e) { }
        if (span === 0) continue;
        out.push(k); skip = Math.max(0, (span || 1) - 1);
      }
      return out;
    };
    const fontOf = function (c) {
      try { const x = c.editAsText(); if (x.getText().length) return { f: x.getFontFamily(0), s: x.getFontSize(0) }; } catch (e) { }
      return null;
    };
    const put = function (cell, text, ref, size) {
      const f = fontOf(cell) || (ref && fontOf(ref)) || {};
      cell.setText(String(text));
      if (!String(text).length) return;
      const x = cell.editAsText();
      x.setFontFamily(f.f || '標楷體');
      x.setFontSize(size || f.s || 14);
    };
    const BIG = '零壹貳參肆伍陸柒捌玖';
    tables.forEach(function (tb) {
      for (let i = 0; i < tb.getNumRows(); i++) {
        const row = tb.getRow(i), vis = visOf(row), t = vis.map(function (k) { return N(row.getCell(k).getText()); });
        const cellAt = function (idx) { return row.getCell(vis[idx]); };
        const nxRow = i + 1 < tb.getNumRows() ? tb.getRow(i + 1) : null, nxVis = nxRow ? visOf(nxRow) : [];
        // 分批(期)付款表所屬年度月份：右邊那格寫「115年度11月份」
        if (/所屬年度月份$/.test(t[0]) && t.length > 1) put(cellAt(1), ym, cellAt(0));
        if (fund) t.forEach(function (x, idx) { if (/^工作計畫-分支計畫/.test(x)) { put(cellAt(idx), fund); did.fund++; } });
        // 用途說明：同一列右邊下一個看得到的格子
        const u = t.indexOf('用途說明');
        if (u >= 0 && u + 1 < t.length && d['用途說明']) { put(cellAt(u + 1), d['用途說明'], cellAt(u), 12); did.use++; }  // 用途說明內容固定 12pt（承辦人指定）
        // 金額數字格：「億 仟 佰 拾 萬 仟 佰 拾 元」那一列的下一列，同一欄寫國字大寫，前面空的格子寫「-」
        const y = t.indexOf('億'), e = t.indexOf('元', y + 1);
        if (y >= 0 && e > y && amt && nxRow) {
          const cols = vis.slice(y, e + 1), s = String(amt);
          if (s.length <= cols.length && cols.every(function (c) { return nxVis.indexOf(c) >= 0; })) {
            cols.forEach(function (c, k) { const p = k - (cols.length - s.length); put(nxRow.getCell(c), p >= 0 ? BIG[+s[p]] : '-', row.getCell(c)); });
            did.digit++;
          } else digitDbg.push(t.join('｜') + ' ／下一列格子 ' + nxVis.join(','));
        } else if (y >= 0 && amt) digitDbg.push(t.join('｜'));
        // 受款人資訊：標題列的下一列。v4.4：網頁有送「受款人資訊」（案件設定的匯款資訊）就填進受款人／金融機構／帳號（／統一編號），
        // 沒送才沿用原檔；最後改匯款金額
        const j = t.findIndex(function (x) { return /匯款金額/.test(x); });
        if (/^受款人/.test(t[0]) && j >= 0 && nxRow) {
          const R = d['受款人資訊'];
          if (R) {
            [[/^受款人/, '受款人'], [/金融機構|銀行/, '金融機構'], [/帳號/, '帳號'], [/統一編號|統編/, '統一編號']].forEach(function (m) {
              const idx = t.findIndex(function (x) { return m[0].test(x); });
              if (idx >= 0 && idx < nxVis.length && R[m[1]]) { put(nxRow.getCell(nxVis[idx]), R[m[1]], cellAt(idx)); did.payee = (did.payee || 0) + 1; }
            });
          }
          if (!N(nxRow.getCell(nxVis[0]).getText())) notes.push('粘存單的受款人是空的，請到網頁案件頁點廠商名稱設定匯款資訊，或自己填');
          if (amt && j < nxVis.length) { put(nxRow.getCell(nxVis[j]), fmt, cellAt(j)); did.pay++; }
        }
        if (t[0] === '合計' && amt && t.length > 1) put(cellAt(1), fmt, cellAt(0));
        // 分批(期)付款表：網頁有送「分批」（契約總價、截至上次已付）就算好填入，沒有就清空
        if (/^(應付總額|截至上次已付金額|本次付款金額|已付金額|未付金額)$/.test(t[0]) && t.length > 1) {
          put(cellAt(1), sp && sp[t[0]] != null ? sp[t[0]].toLocaleString('en-US') : '', cellAt(0));
          if (sp && sp[t[0]] != null) did.split++;
        }
      }
    });
    if (d['用途說明'] && !did.use) notes.push('找不到「用途說明」那一格，用途沒改');
    if (fund && !did.fund) notes.push('找不到「工作計畫-分支計畫」那一格，科目沒填');
    if (!fund) notes.push('案件這一期沒有登記經費科目，工作計畫與用途別科目請自己確認');
    if (sp && !did.split) notes.push('找不到分批(期)付款表（應付總額、截至上次已付金額…那幾列），沒填');
    if (amt && !did.digit) {
      const bt = body.getText(), k = bt.indexOf('億');
      notes.push('找不到金額數字格（億仟佰拾萬仟佰拾元），金額沒改' + (digitDbg.length ? '（那一列：' + digitDbg[0].slice(0, 120) + '）' : k >= 0 ? '（「億」附近：' + JSON.stringify(bt.slice(Math.max(0, k - 10), k + 40)) + '；表格 ' + tables.length + ' 個）' : '（文件裡找不到「億」）'));
    }
    if (amt && !did.pay) notes.push('找不到受款人資訊的匯款金額，沒改');
    if (d['受款人資訊'] && !did.payee) notes.push('找不到受款人／金融機構／帳號那一列，匯款資訊沒填，請自己確認');
    doc.saveAndClose();
    const res = UrlFetchApp.fetch('https://docs.google.com/document/d/' + gid + '/export?format=docx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() === 200) folder.createFile(res.getBlob().setName(name + '.docx'));
    else notes.push(name + ' 匯出 .docx 失敗（' + res.getResponseCode() + '），只產出 PDF');
    return DriveApp.getFileById(gid).getAs(MimeType.PDF);
  } finally {
    try { DriveApp.getFileById(gid).setTrashed(true); } catch (e) { }
  }
}

/** v3.4「來文附件」：保固金收據。先找來文所在資料夾裡檔名有關鍵字（收據）的檔；沒有就取來文 PDF 第 2 頁以後；來文只有 1 頁就列缺件 */
async function receiptParts_(att, notes) {
  const L = att['來文'], kw = String(att['關鍵字'] || '收據');
  if (!L || !L.id) { notes.push('沒有廠商來文，收據請自己附'); return []; }
  let f;
  try { f = Drive.Files.get(L.id, { fields: 'id,name,parents', supportsAllDrives: true }); }
  catch (e) { notes.push('讀不到來文：' + e.message); return []; }
  const par = (f.parents || [])[0];
  if (par) {
    const hits = driveList_("'" + par + "' in parents and trashed = false and name contains '" + kw.replace(/'/g, "\\'") + "'", 'files(id,name)').filter(function (x) { return x.id !== f.id; });
    if (hits.length) return hits.map(function (x) { return { blob: pdfBlobOf_(x.id), pages: null }; });
  }
  const blob = pdfBlobOf_(f.id);
  let n = 0;
  try { n = (await pdfLib_().PDFDocument.load(new Uint8Array(blob.getBytes()), { ignoreEncryption: true })).getPageCount(); } catch (e) { }
  if (n < 2) { notes.push('來文資料夾沒有檔名含「' + kw + '」的檔，來文也只有 ' + (n || '?') + ' 頁，收據請自己附'); return []; }
  notes.push('取來文「' + f.name + '」第 2–' + n + ' 頁當收據，請確認');
  return [{ blob: blob, pages: Array.from({ length: n - 1 }, function (_, k) { return k + 1; }) }];
}

/** v3.3「簽到表」：d＝{標題:[…], 日期, 地點, 出席單位:[…]}；做成 Google 文件 → 匯出 .docx 放進輸出資料夾，回傳 PDF blob */
function signSheet_(d, name, folder, notes) {
  const doc = DocumentApp.create(name), id = doc.getId();
  try {
    DriveApp.getFileById(id).moveTo(folder);
    const b = doc.getBody(), A = DocumentApp.HorizontalAlignment, FONT = '標楷體';
    b.setMarginTop(56).setMarginBottom(56).setMarginLeft(64).setMarginRight(64);
    const titles = [].concat(d['標題'] || ['驗收會議 簽到表']);
    titles.forEach(function (t, i) {
      // Paragraph.setText 不會回傳段落，要分開寫
      let p; if (i === 0) { p = b.getParagraphs()[0]; p.setText(String(t)); } else p = b.appendParagraph(String(t));
      p.setAlignment(A.CENTER).setSpacingAfter(i === titles.length - 1 ? 12 : 2);
      p.editAsText().setFontFamily(FONT).setFontSize(i === titles.length - 1 ? 20 : 16).setBold(true);
    });
    [['日期：', d['日期']], ['會議地點：', d['地點']]].forEach(function (x) {
      const p = b.appendParagraph(x[0] + String(x[1] || '')); p.editAsText().setFontFamily(FONT).setFontSize(14).setBold(false);
    });
    const units = [].concat(d['出席單位'] || []);
    const rows = [['出席單位', '簽名']].concat(units.map(function (u) { return [String(u), '']; }), [['', ''], ['', '']]);
    const tb = b.appendTable(rows);
    tb.setBorderWidth(1);
    for (let r = 0; r < tb.getNumRows(); r++) {
      const row = tb.getRow(r);
      row.setMinimumHeight(r ? 56 : 28);
      for (let k = 0; k < row.getNumCells(); k++) {
        const c = row.getCell(k);
        c.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
        c.editAsText().setFontFamily(FONT).setFontSize(14).setBold(r === 0);
        c.getChild(0).asParagraph().setAlignment(r === 0 ? A.CENTER : A.LEFT);
      }
    }
    tb.setColumnWidth(0, 220);
    doc.saveAndClose();
    const res = UrlFetchApp.fetch('https://docs.google.com/document/d/' + id + '/export?format=docx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() === 200) folder.createFile(res.getBlob().setName(name + '.docx'));
    else notes.push(name + ' 匯出 .docx 失敗（' + res.getResponseCode() + '），只產出 PDF');
    return DriveApp.getFileById(id).getAs(MimeType.PDF);
  } finally {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { }
  }
}

/** v4「新製作」：d＝{標題, 段落:[…], 表格:[[表頭…],[…]…], 結尾:[…]}；做成 Google 文件 → 匯出 .docx 放進輸出資料夾，回傳 PDF blob */
function makeDoc_(d, name, folder, notes) {
  const doc = DocumentApp.create(name), id = doc.getId();
  try {
    DriveApp.getFileById(id).moveTo(folder);
    const b = doc.getBody(), A = DocumentApp.HorizontalAlignment, FONT = '標楷體';
    b.setMarginTop(56).setMarginBottom(56).setMarginLeft(64).setMarginRight(64);
    const t = b.getParagraphs()[0]; t.setText(String(d['標題'] || name));
    t.setAlignment(A.CENTER).setSpacingAfter(12); t.editAsText().setFontFamily(FONT).setFontSize(18).setBold(true);
    const para = function (s) { const p = b.appendParagraph(String(s)); p.editAsText().setFontFamily(FONT).setFontSize(14).setBold(false); };
    [].concat(d['段落'] || []).forEach(para);
    const rows = [].concat(d['表格'] || []).filter(function (r) { return Array.isArray(r) && r.length; });
    if (rows.length) {
      const w = Math.max.apply(null, rows.map(function (r) { return r.length; }));
      const tb = b.appendTable(rows.map(function (r) { const x = r.map(String); while (x.length < w) x.push(''); return x; }));
      tb.setBorderWidth(1);
      for (let r = 0; r < tb.getNumRows(); r++) for (let k = 0; k < tb.getRow(r).getNumCells(); k++) tb.getRow(r).getCell(k).editAsText().setFontFamily(FONT).setFontSize(12).setBold(r === 0);
    }
    [].concat(d['結尾'] || []).forEach(para);
    doc.saveAndClose();
    const res = UrlFetchApp.fetch('https://docs.google.com/document/d/' + id + '/export?format=docx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() === 200) folder.createFile(res.getBlob().setName(name + '.docx'));
    else notes.push(name + ' 匯出 .docx 失敗（' + res.getResponseCode() + '），只產出 PDF');
    return DriveApp.getFileById(id).getAs(MimeType.PDF);
  } finally {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { }
  }
}

// ============================== 8. 公文範例（v4） ==============================
//
// 擬稿改成「以範例為主、AI 推理」：範例一律放在承辦人個人雲端硬碟「公文範本」底下兩個資料夾（已共用給公務帳號）：
//   01_採購單位            採購單位的例稿與空白書表：例稿掃描時順便照原檔名複製進去（新版覆蓋同一個檔，舊版留在雲端硬碟版本紀錄；
//                          撤下的檔名前面加「已撤下_」；不同階段資料夾有同名檔時，檔名前面加階段資料夾名）
//   02_履約助手公文範例     「存成例稿」：承辦人在網頁進度對帳按「存成例稿」→ 國網版試算表「存成例稿」分頁寫一列（狀態「待處理」）
//                          → 本程式把公文複製到公務帳號的「例稿去個資暫存」資料夾 → Workspace Studio「例稿去個資」請 Gemini 去個資，
//                          寫進只有公務帳號能存取的「例稿去個資結果」試算表 → 本程式再用規則掃一次（案名、案號、廠商、日期、文號、金額、
//                          網址、電話、Email、職稱後的人名），做成 Word 存進 02，檔名和原檔一樣（副檔名 .docx），暫存複本丟垃圾桶。
// 沒去個資的檔案不會離開公務帳號：傳到個人雲端硬碟的只有最後那份 Word。

const EX_TAB = '存成例稿';
const EX_HEAD = ['申請時間', '檔案ID', '檔名', '案件', '案件全名', '案號', '廠商', '狀態', '處理時間', '結果', '例稿檔案ID'];
const EX_STUDIO_HEAD = ['檔名', '文別', '附件行', '主旨', '說明', '擬辦', '會核意見', '附件說明', '自查', '同步時間'];
const EX_PREFIX = '例稿去個資';

/** 公文範例第一次設定：建立例稿去個資暫存資料夾、去個資結果試算表、國網版試算表「存成例稿」分頁，檢查兩個範例資料夾寫得進去 */
function exampleSetup() {
  let staging = propFolder_('exStagingFolderId');
  if (!staging) {
    staging = DriveApp.getRootFolder().createFolder('例稿去個資暫存（Studio 監看，請勿手動放檔）');
    PROPS.setProperty('exStagingFolderId', staging.getId());
  }
  Logger.log('✔ 例稿去個資暫存資料夾：' + staging.getName() + '\n   ' + staging.getUrl());
  let studio = propSheet_('exStudioSheetId');
  if (!studio) {
    studio = SpreadsheetApp.create('例稿去個資結果（Studio 寫入，請勿分享）');
    const s = studio.getSheets()[0]; s.setName('去個資結果'); writeHead_(s, EX_STUDIO_HEAD);
    s.getRange(1, 1, s.getMaxRows(), EX_STUDIO_HEAD.length).setNumberFormat('@');
    PROPS.setProperty('exStudioSheetId', studio.getId());
  }
  Logger.log('✔ 例稿去個資結果試算表：' + studio.getUrl() + '\n   ⚠ 這份不要分享給任何人，分享了 Studio 就寫不進去。');
  bridgeTab_(EX_TAB, EX_HEAD);
  [['01_採購單位', CONFIG.exampleProcFolderId], ['02_履約助手公文範例', CONFIG.exampleMineFolderId]].forEach(function (x) {
    try {
      const f = DriveApp.getFolderById(x[1]), probe = f.createFile('履約助手寫入測試（可刪）.txt', 'test');
      probe.setTrashed(true);
      Logger.log('✔ ' + x[0] + '：「' + f.getName() + '」寫得進去');
    } catch (e) { Logger.log('✕ ' + x[0] + '：寫不進去，請確認個人帳號已把資料夾共用給公務帳號、權限是「編輯者」（' + e.message + '）'); }
  });
  Logger.log('\n下一步：\n  1. 照 AI部署指引.md 第 5.2 節到 Workspace Studio 建立流程「例稿去個資」（監看上面的暫存資料夾、寫入上面的試算表）\n  2. 執行 procMirrorNow 把採購單位的例稿與書表複製到 01_採購單位');
}

/** 立刻把採購單位的例稿與書表複製到 01_採購單位（不想等 24 小時時用；不用 Studio） */
function procMirrorNow() {
  const ctx = { t0: Date.now() };
  const res = tplList_(ctx);
  if (!res.complete) { Logger.log('⚠ 資料夾太大，這次沒掃完，再執行一次'); return; }
  procMirror_(ctx, res);
}

/** 立刻處理「存成例稿」（不想等 10 分鐘時用） */
function exampleNow() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('自動執行正在跑，請稍後再試'); return; }
  try { exampleTick_(loadCtx_()); } finally { lock.releaseLock(); }
}

/** 採購單位資料夾的所有檔案（例稿＋書表）照原檔名複製到 01_採購單位；對照記在指令碼屬性 procMirror（原檔ID → {複本ID, 上傳時間, 檔名}） */
function procMirror_(ctx, res) {
  if (!CONFIG.exampleProcFolderId) return;
  const dest = DriveApp.getFolderById(CONFIG.exampleProcFolderId);
  let map = {};
  try { map = JSON.parse(PROPS.getProperty('procMirror') || '{}'); } catch (e) { }
  const all = res.files.concat(res.others).filter(function (f) { return f.id && f.name && String(f.name).indexOf('~$') !== 0 && !/（捷徑，打不開原檔）$/.test(f.name); });
  const cnt = {};
  all.forEach(function (f) { cnt[f.name] = (cnt[f.name] || 0) + 1; });
  const nameOf = function (f) { return cnt[f.name] > 1 ? safeName_(String(f.path).split('/').pop() + '_' + f.name) : f.name; };
  let added = 0, updated = 0, gone = 0;
  const seen = {};
  all.forEach(function (f) {
    seen[f.id] = true;
    if (timeUp_(ctx)) return;
    const m = map[f.id], nm = nameOf(f);
    try {
      if (m && m.copy) {
        if (m.up === f.uploaded && !m.gone) return;
        // 新版：覆蓋同一個複本的內容（雲端硬碟保留舊版本），檔名跟著更新
        Drive.Files.update({ name: nm }, m.copy, DriveApp.getFileById(f.id).getBlob(), { supportsAllDrives: true });
        map[f.id] = { copy: m.copy, up: f.uploaded, name: nm };
        updated++;
      } else {
        const cp = Drive.Files.copy({ name: nm, parents: [dest.getId()] }, f.id, { supportsAllDrives: true });
        map[f.id] = { copy: cp.id, up: f.uploaded, name: nm };
        added++;
      }
    } catch (e) { Logger.log('⚠ 複製「' + f.name + '」到 01_採購單位 失敗：' + e.message); }
  });
  Object.keys(map).forEach(function (id) {
    const m = map[id];
    if (seen[id] || m.gone) return;
    try { const cf = DriveApp.getFileById(m.copy); if (cf.getName().indexOf('已撤下_') !== 0) cf.setName('已撤下_' + cf.getName()); } catch (e) { }
    m.gone = true; gone++;
  });
  PROPS.setProperty('procMirror', JSON.stringify(map));
  Logger.log('01_採購單位：新增 ' + added + '、更新 ' + updated + '、標為已撤下 ' + gone + '（共 ' + all.length + ' 個檔）');
}

function exReady_() { return !!PROPS.getProperty('exStagingFolderId') && !!PROPS.getProperty('exStudioSheetId'); }

function exampleTick_(ctx) {
  if (!exReady_()) return;
  try {
    const sh = SpreadsheetApp.openById(CONFIG.bridgeSheetId).getSheetByName(EX_TAB);
    if (!sh || sh.getLastRow() < 2) return;
    const all = sh.getDataRange().getValues(), h = all[0].map(function (x) { return String(x).trim(); }), c = {};
    EX_HEAD.forEach(function (k) { c[k] = h.indexOf(k); });
    if (c['檔案ID'] < 0 || c['狀態'] < 0) { Logger.log('⚠ 「' + EX_TAB + '」分頁第一列的欄名被改掉了'); return; }
    const rows = all.slice(1).map(function (r) { return r.map(cellText_); });
    const put = function (i, cells) { Object.keys(cells).forEach(function (k) { if (c[k] >= 0) sh.getRange(i + 2, c[k] + 1).setNumberFormat('@').setValue(cells[k]); rows[i][c[k]] = cells[k]; }); };
    const v = function (i, k) { return c[k] < 0 ? '' : rows[i][c[k]]; };
    const staging = propFolder_('exStagingFolderId');
    // 1. 待處理 → 複製到暫存資料夾送 Studio
    for (let i = 0; i < rows.length && !timeUp_(ctx); i++) {
      if (v(i, '狀態') !== '待處理' || !v(i, '檔案ID')) continue;
      if (monthCount_() >= CONFIG.monthlyBudget) { Logger.log('⚠ 本月 Studio 額度已用完，存成例稿留到下個月'); break; }
      try {
        const src = DriveApp.getFileById(v(i, '檔案ID'));
        src.makeCopy([EX_PREFIX, v(i, '檔案ID'), src.getName()].join(SEP), staging);
        bumpMonth_();
        put(i, { '狀態': '去個資中', '處理時間': nowStr_(), '結果': '' });
      } catch (e) { put(i, { '狀態': '失敗', '處理時間': nowStr_(), '結果': '讀不到原檔：' + e.message }); }
    }
    // 2. Studio 寫回的去個資結果 → 規則再掃一次 → Word 存進 02
    const ss = propSheet_('exStudioSheetId'), rs = ss.getSheetByName('去個資結果'), data = rs.getDataRange().getValues();
    const sh2 = data[0].map(String), col = function (n) { return sh2.indexOf(n); }, iName = col('檔名'), iSync = col('同步時間');
    for (let r = 1; r < data.length && !timeUp_(ctx); r++) {
      const s = data[r];
      if (s.every(function (x) { return x === '' || x == null; }) || s[iSync]) continue;
      const parts = String(s[iName] || '').split(SEP), oid = parts[0].trim() === EX_PREFIX ? String(parts[1] || '').trim() : '';
      let i = -1;
      for (let k = rows.length - 1; k >= 0; k--) if (v(k, '檔案ID') === oid && v(k, '狀態') === '去個資中') { i = k; break; }
      if (i < 0) { rs.getRange(r + 1, iSync + 1).setValue('找不到申請 ' + nowStr_()); continue; }
      const g = function (n) { const j = col(n); return j < 0 ? '' : cellText_(s[j]); };
      try {
        // v4.3：網頁有送「例稿檔名」（期別事由_文別_日期）就用它當 02 的檔名，沒有才沿用原檔名
        const iNew = h.indexOf('例稿檔名'), newName = iNew >= 0 ? cellText_(rows[i][iNew]) : '';
        const out = exBuildDoc_(newName || v(i, '檔名'), g, { 案件: v(i, '案件'), 案件全名: v(i, '案件全名'), 案號: v(i, '案號'), 廠商: v(i, '廠商') });
        put(i, { '狀態': '已完成', '處理時間': nowStr_(), '結果': out.msg, '例稿檔案ID': out.id });
      } catch (e) { put(i, { '狀態': '失敗', '處理時間': nowStr_(), '結果': '做成 Word 失敗：' + e.message }); }
      rs.getRange(r + 1, iSync + 1).setValue(nowStr_());
      // 暫存複本丟垃圾桶
      const it = staging.getFiles();
      while (it.hasNext()) { const f = it.next(); if (f.getName().indexOf(EX_PREFIX + SEP + oid + SEP) === 0) f.setTrashed(true); }
    }
    // 3. 太久沒結果 → 失敗
    const limit = Date.now() - CONFIG.failAfterMinutes * 60000;
    rows.forEach(function (row, k) {
      if (v(k, '狀態') !== '去個資中') return;
      const t = parseTime_(v(k, '處理時間'));
      if (t && t < limit) put(k, { '狀態': '失敗', '結果': '送出 ' + CONFIG.failAfterMinutes + ' 分鐘後還沒有去個資結果：到 Studio 看「例稿去個資」的執行紀錄，修好後把狀態改回「待處理」' });
    });
  } catch (e) {
    Logger.log('⚠ 存成例稿出錯（不影響公文送件）：' + e.message);
  }
}

/** 規則再掃一次：Gemini 漏掉的已知名稱、日期、文號、金額、網址、電話、Email、職稱後的人名 → 換成標記；回傳 {text, n} */
function exMask_(text, known) {
  let s = String(text || ''), n = 0;
  const rep = function (re, to) { s = s.replace(re, function (m) { n++; return typeof to === 'function' ? to(m) : to; }); };
  const lit = function (x) { return String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  const names = [[known.案件全名, '〔案名〕'], [known.案件, '〔案名〕']];
  String(known.廠商 || '').split(/[、,，\n]/).forEach(function (v) { names.push([v.trim(), '〔廠商〕']); });
  names.sort(function (a, b) { return String(b[0] || '').length - String(a[0] || '').length; });
  names.forEach(function (x) { if (x[0] && String(x[0]).length >= 2) rep(new RegExp(lit(x[0]), 'g'), x[1]); });
  const no = String(known.案號 || '').match(/^[^（(\s]+/);
  if (no && no[0].length >= 4) rep(new RegExp(lit(no[0]) + '(-\\d+)?', 'g'), '〔案號〕');
  rep(/[A-Z]{2}\d{6}(?:-\d+)?/g, '〔案號〕');
  rep(/https?:\/\/[^\s，。）)」]+/g, '〔網址〕');
  rep(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '〔聯絡方式〕');
  rep(/0\d{1,2}-?\d{3,4}-?\d{4}/g, '〔聯絡方式〕');
  // 日期先換，免得「…日○○字第…號」被文號規則連「日」一起吃掉
  const WK = '(?:\\s*[（(](?:星期)?[一二三四五六日][）)])?';
  rep(new RegExp('(?<![\\d〔])\\d{2,3}\\s*年\\s*\\d{1,2}\\s*月(?:\\s*\\d{1,2}\\s*日)?' + WK, 'g'), '〔日期〕');
  rep(/(?<![\d〔/])\d{2,3}\/\d{1,2}\/\d{1,2}/g, '〔日期〕');
  rep(new RegExp('(?<![\\d〔])\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日' + WK, 'g'), '〔日期〕');
  rep(/(?:[（(]\d{2,3}[）)])?[一-鿿]{1,12}字第\s*[\dA-Za-z]+\s*號/g, '〔文號〕');
  rep(/第\s*\d{6,}\s*號/g, '第〔文號〕號');
  rep(/(?<![\d〔])1\d{9}(?!\d)/g, '〔文號〕');
  rep(/新臺幣[^，。；、\n]{0,24}?元整?/g, '〔金額〕');
  rep(/\d[\d,]*(?:\.\d+)?\s*萬?\s*元整?/g, '〔金額〕');
  rep(/(高級分析師|系統分析師|分析師|專門委員|代理副司長|副司長|司長|副處長|處長|主任秘書|科長|專員|科員|技正|視察|參議|承辦人)\s*([一-鿿]{2,3})(?![一-鿿〕])/g,
    function (m) { const t = m.match(/^(高級分析師|系統分析師|分析師|專門委員|代理副司長|副司長|司長|副處長|處長|主任秘書|科長|專員|科員|技正|視察|參議|承辦人)/)[0]; return t + '〔姓名〕'; });
  return { text: s, n: n };
}

/** 去個資結果 → Word（存進 02_履約助手公文範例，檔名和原檔一樣、副檔名 .docx；同名舊檔丟垃圾桶）；回傳 {id, msg} */
function exBuildDoc_(origName, g, known) {
  const dest = DriveApp.getFolderById(CONFIG.exampleMineFolderId);
  const base = String(origName || '公文').replace(/\.[A-Za-z0-9]{1,5}$/, '');
  let masked = 0;
  const m = function (t) { const r = exMask_(t, known); masked += r.n; return r.text; };
  const none = function (t) { return !t || /^無$/.test(String(t).trim()); };
  const lines = function (t) { return String(t || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(String); };
  const doc = DocumentApp.create(base), id = doc.getId();
  try {
    const b = doc.getBody(), FONT = '標楷體';
    b.setMarginTop(56).setMarginBottom(56).setMarginLeft(64).setMarginRight(64);
    const para = function (t, o) { const p = b.appendParagraph(String(t)); p.editAsText().setFontFamily(FONT).setFontSize((o && o.size) || 14).setBold(!!(o && o.bold)); return p; };
    // Paragraph.setText() 沒有回傳值，不能接著 .editAsText()（v4 的錯：每份都「Cannot read properties of null」）
    const p0 = b.getParagraphs()[0]; p0.setText(g('文別') || '公文'); p0.editAsText().setFontFamily(FONT).setFontSize(20).setBold(true);
    if (!none(g('附件行'))) para('附件：' + m(g('附件行')));
    if (!none(g('主旨'))) para((/簽$|^函|書函/.test(g('文別')) && !/便簽/.test(g('文別')) ? '主旨：' : '') + m(g('主旨')));
    if (!none(g('說明'))) { if (!/便簽/.test(g('文別'))) para('說明：'); lines(g('說明')).forEach(function (l) { para(m(l)); }); }
    if (!none(g('擬辦'))) { para('擬辦：'); lines(g('擬辦')).forEach(function (l) { para(m(l)); }); }
    if (!none(g('會核意見'))) { para('【會核意見】', { bold: true, size: 14 }); lines(g('會核意見')).forEach(function (l) { para(m(l), { size: 12 }); }); }
    if (!none(g('附件說明'))) { para('【附件說明】', { bold: true, size: 14 }); lines(g('附件說明')).forEach(function (l) { para(m(l), { size: 12 }); }); }
    doc.saveAndClose();
    const res = UrlFetchApp.fetch('https://docs.google.com/document/d/' + id + '/export?format=docx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('匯出 .docx 失敗（' + res.getResponseCode() + '）');
    const old = dest.getFilesByName(base + '.docx');
    while (old.hasNext()) old.next().setTrashed(true);
    const f = dest.createFile(res.getBlob().setName(base + '.docx'));
    const self = String(g('自查') || '').trim();
    return { id: f.getId(), msg: '已存進 02_履約助手公文範例：「' + base + '.docx」' + (masked ? '；程式另外換掉 ' + masked + ' 處 Gemini 漏掉的' : '') + (self && !/^無$/.test(self) ? '；Gemini 自查提醒過可能留著的內容，請打開確認' : '') };
  } finally {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { }
  }
}

// ============================== 共用 ==============================

function loadCtx_() {
  const log = propSheet_('logSheetId'), studio = propSheet_('studioSheetId');
  if (!log || !studio) throw new Error('還沒執行 setup');
  const ctx = { t0: Date.now(), logSheet: log.getSheetByName('送件紀錄'), regSheet: log.getSheetByName('資料夾登記'), studioSheet: studio.getSheetByName('判讀結果'),
    reg: {}, regJson: {}, logRow: {}, children: {}, folders: {}, under: {}, archived: {} };
  try { ctx.archived = JSON.parse(PROPS.getProperty('archivedMaps') || '{}'); } catch (e) { }
  ctx.regSheet.getDataRange().getValues().slice(1).forEach(function (r) { ctx.regJson[r[0]] = true; addReg_(ctx, r); });
  ctx.logData = ctx.logSheet.getDataRange().getValues().slice(1);
  ctx.logData.forEach(function (r, i) { if (r[1]) ctx.logRow[r[1]] = i + 2; });
  return ctx;
}

function appendLog_(ctx, rows) {
  const start = ctx.logSheet.getLastRow() + 1;
  ctx.logSheet.getRange(start, 1, rows.length, LOG_HEAD.length).setValues(rows);
  rows.forEach(function (r, k) { ctx.logData.push(r); ctx.logRow[r[1]] = start + k; });
}

/** cells：{欄號(1起算): 值} */
function setLog_(ctx, r, cells) {
  Object.keys(cells).forEach(function (c) {
    ctx.logSheet.getRange(r, Number(c)).setValue(cells[c]);
    ctx.logData[r - 2][Number(c) - 1] = cells[c];
  });
}

function underRoot_(ctx, folderId) {
  let cur = folderId;
  const seen = [];
  for (let i = 0; i < 30 && cur; i++) {
    if (cur === CONFIG.rootFolderId) { seen.forEach(function (x) { ctx.under[x] = true; }); return true; }
    if (ctx.under[cur] !== undefined) { const ok = ctx.under[cur]; seen.forEach(function (x) { ctx.under[x] = ok; }); return ok; }
    seen.push(cur);
    const info = folderInfo_(ctx, cur);
    cur = info && info.parent;
  }
  seen.forEach(function (x) { ctx.under[x] = false; });
  return false;
}

function folderInfo_(ctx, id) {
  if (ctx.folders[id] !== undefined) return ctx.folders[id];
  let info = null;
  try {
    const f = Drive.Files.get(id, { fields: 'id,name,parents', supportsAllDrives: true });
    info = { name: f.name, parent: f.parents && f.parents[0] };
  } catch (e) { }
  return (ctx.folders[id] = info);
}

function driveList_(q, fields) {
  const out = [];
  let pageToken = null;
  do {
    const args = { q: q, fields: 'nextPageToken,' + fields, pageSize: 1000, supportsAllDrives: true, includeItemsFromAllDrives: true };
    if (pageToken) args.pageToken = pageToken;
    const res = Drive.Files.list(args);
    (res.files || []).forEach(function (f) { out.push(f); });
    pageToken = res.nextPageToken;
  } while (pageToken);
  return out;
}

function startToken_() {
  return Drive.Changes.getStartPageToken({ supportsAllDrives: true }).startPageToken;
}

/** 進階服務 Drive v3 的 changes.list：pageToken 是必填參數 */
function listChanges_(token, args) {
  try { return Drive.Changes.list(token, args); }
  catch (e) { const a = JSON.parse(JSON.stringify(args)); a.pageToken = token; return Drive.Changes.list(a); }
}

function getRoot_() {
  if (/請貼上/.test(CONFIG.rootFolderId)) throw new Error('請先在程式最上面填 rootFolderId（委外案總資料夾的 ID）');
  try { return DriveApp.getFolderById(CONFIG.rootFolderId); }
  catch (e) { throw new Error('打不開委外案總資料夾，請確認 rootFolderId 正確：' + e.message); }
}

function getBridge_() {
  const ss = SpreadsheetApp.openById(CONFIG.bridgeSheetId), sh = ss.getSheetByName(CONFIG.bridgeTab);
  if (!sh) throw new Error('國網版試算表裡找不到分頁「' + CONFIG.bridgeTab + '」');
  return sh;
}

function propFolder_(key) {
  const id = PROPS.getProperty(key);
  if (!id) return null;
  try { const f = DriveApp.getFolderById(id); return f.isTrashed() ? null : f; } catch (e) { return null; }
}

function propSheet_(key) {
  const id = PROPS.getProperty(key);
  if (!id) return null;
  try { return SpreadsheetApp.openById(id); } catch (e) { return null; }
}

function writeHead_(sh, head) {
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  sh.setFrozenRows(1);
}

function isShared_(id) {
  try { const f = DriveApp.getFileById(id); return f.getEditors().length + f.getViewers().length > 0 || f.getSharingAccess() !== DriveApp.Access.PRIVATE; }
  catch (e) { return false; }
}

function countFiles_(folder) {
  let n = 0; const it = folder.getFiles();
  while (it.hasNext()) { it.next(); n++; }
  return n;
}

function monthKey_() { return 'sent_' + Utilities.formatDate(new Date(), TZ, 'yyyyMM'); }
function monthCount_() { return Number(PROPS.getProperty(monthKey_()) || 0); }
function bumpMonth_() {
  const n = monthCount_() + 1;
  PROPS.setProperty(monthKey_(), String(n));
  if (n === CONFIG.warnAt) {
    try {
      MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '履約公文送件：本月 Studio 用量已達 ' + n + ' 次',
        '本月已送 ' + n + ' 份公文給 Workspace Studio 判讀，上限約 ' + CONFIG.monthlyBudget + ' 次。用完後待送的檔案會留到下個月。');
    } catch (e) { }
  }
}

function nowStr_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function parseTime_(v) {
  if (v instanceof Date) return v.getTime();
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
  return m ? Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':00+08:00') : 0;
}
function timeUp_(ctx) { return Date.now() - ctx.t0 > CONFIG.maxSeconds * 1000; }


// ======================== 三、期程通知（由正式版「期程通知.gs」產生）========================
const GW_NOTIFY = (function () {
/**
 * 履約助手｜期程通知（Email、Google 行事曆）
 *
 * 履約助手網頁把「要通知的項目」抄到試算表「期程通知」分頁（每列已算好 Email 通知日、行事曆通知日）。
 * 這支程式每個平日早上跑一次：今天已到（或已過）通知日、且「通知紀錄」分頁沒記過的項目，
 *   - Email：合成一封彙整信，寄到網頁設定的信箱（留空＝安裝這支程式的帳號）
 *   - 行事曆：在網頁設定的日曆（留空＝這個帳號的預設日曆），於到期日建一個全天行程
 * 收件信箱與日曆 ID 由網頁寫在「通知設定」分頁。
 * 發送成功就記一列到「通知紀錄」，同一項目同一方式只通知一次。到期日已過 7 天以上的不補發。
 *
 * 安裝：見同資料夾「安裝步驟.md」。只要填 SHEET_ID，執行一次 setup()。
 */

// ===== 設定 =====
const SHEET_ID = gwProp_('gwSheetId');
const RUN_HOUR = 7;            // 每天幾點左右執行（台北時間）
const SKIP_OLDER_DAYS = 7;     // 到期日已過幾天以上就不補發
const TAB_ITEMS = '期程通知';
const TAB_LOG = '通知紀錄';
const TAB_CONF = '通知設定';
const TZ = 'Asia/Taipei';

// ===== 安裝：建立每日觸發 =====
function setup() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'gwNotifyDaily')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('gwNotifyDaily').timeBased().atHour(RUN_HOUR).everyDays(1).inTimezone(TZ).create();
  logSheet_(); // 確認通知紀錄分頁存在
  refreshCalendars();
  Logger.log('已設定每天 %s 點左右執行 runDaily。可以先執行 previewToday() 看今天會通知哪些項目（不會真的發送）。', RUN_HOUR);
}

// ===== 預覽：只列出今天會通知的項目，不發送、不記錄 =====
function previewToday() {
  refreshCalendars();
  const plan = plan_();
  const dest = dest_();
  Logger.log('今天 %s，Email %s 項（寄到 %s）、行事曆 %s 項（登記在 %s）', plan.today, plan.email.length, dest.to, plan.calendar.length, dest.calName);
  plan.email.forEach(x => Logger.log('[Email] %s', line_(x, plan.today)));
  plan.calendar.forEach(x => Logger.log('[行事曆] %s %s', x.date, title_(x)));
}

// ===== 每日執行 =====
function runDaily() {
  try { refreshCalendars(); } catch (e) { Logger.log('更新日曆清單失敗：%s', e); }
  const today = today_();
  const wd = new Date(today + 'T12:00:00+08:00').getDay();
  if (wd === 0 || wd === 6) return; // 週末不發，週一會補上（通知日已過的也會通知）

  const plan = plan_();
  const log = logSheet_();
  const dest = dest_();

  if (plan.email.length) {
    try {
      const body = [
        '以下契約基準項目已到你設定的提前通知日：', '',
        ...plan.email.map(x => '・' + line_(x, plan.today)), '',
        '日期標「推算」的是依契約規則推估的發生日，不是契約期限。',
        '這封信由履約助手「設定期程通知」的 Apps Script 自動寄出；要調整通知的案件、類型或天數，請到履約助手網頁修改。'
      ].join('\n');
      MailApp.sendEmail(dest.to,'履約期程通知｜' + rocCompact_(today) + '｜共 ' + plan.email.length + ' 項', body);
      plan.email.forEach(x => record_(log, x, 'email', '已寄出'));
    } catch (e) {
      Logger.log('寄信失敗：%s', e);
    }
  }

  const cal = dest.cal;
  if (plan.calendar.length && !cal) Logger.log('找不到日曆「%s」，或這個帳號沒有它的編輯權限；本次沒有建立行程，下次會再試。', dest.calId);
  if (cal) plan.calendar.forEach(x => {
    try {
      const p = x.date.split('-').map(Number);
      cal.createAllDayEvent(title_(x), new Date(p[0], p[1] - 1, p[2]), {
        description: [
          '案件：' + x.caseName,
          '項目：' + x.name,
          (x.kind === '期限' ? '契約期限：' : '推算日期（不是契約期限，實際依前一步完成時間調整）：') + x.date,
          x.url ? 'Notion：' + x.url : '',
          '', '由履約助手「設定期程通知」建立'
        ].filter(s => s !== null).join('\n')
      });
      record_(log, x, 'calendar', '已建立');
    } catch (e) {
      Logger.log('建立行程失敗（%s）：%s', x.name, e);
    }
  });
}

// ===== 日曆清單：把這個帳號可以新增行程的日曆寫進「通知設定」分頁，網頁就能用下拉選單選 =====
// 寫在第 5 列以下（第 1–3 列是網頁寫的收件信箱與日曆 ID，兩邊互不覆蓋）。setup、previewToday、每天執行時都會更新。
const CAL_ROW = 5;
function refreshCalendars() {
  const items = [];
  let token;
  do {
    const r = Calendar.CalendarList.list({ minAccessRole: 'writer', maxResults: 250, pageToken: token });
    (r.items || []).forEach(c => items.push([c.summaryOverride || c.summary || c.id, c.id, c.primary ? '預設日曆' : c.accessRole === 'owner' ? '擁有者' : '可編輯']));
    token = r.nextPageToken;
  } while (token);
  items.sort((a, b) => (b[2] === '預設日曆') - (a[2] === '預設日曆'));
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(TAB_CONF);
  if (!sh) sh = ss.insertSheet(TAB_CONF);
  const need = CAL_ROW + items.length + 1;
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  if (sh.getMaxColumns() < 3) sh.insertColumnsAfter(sh.getMaxColumns(), 3 - sh.getMaxColumns());
  sh.getRange(CAL_ROW, 1, sh.getMaxRows() - CAL_ROW + 1, 3).clearContent();
  const rows = [['可用日曆（Apps Script 寫入）', '日曆ID', '權限｜更新 ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') + '｜' + Session.getEffectiveUser().getEmail()], ...items];
  sh.getRange(CAL_ROW, 1, rows.length, 3).setNumberFormat('@').setValues(rows);
  Logger.log('可新增行程的日曆 %s 個：%s', items.length, items.map(x => x[0]).join('、'));
}

// ===== 內部 =====
// 收件信箱與日曆：網頁寫在「通知設定」分頁（A 欄項目、B 欄值）；留空就用安裝這支程式的帳號
function dest_() {
  const conf = {};
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(TAB_CONF);
  if (sh) sh.getDataRange().getValues().forEach(r => { conf[String(r[0]).trim()] = String(r[1] || '').trim(); });
  const to = conf['Email收件人'] || Session.getEffectiveUser().getEmail();
  const calId = conf['日曆ID'] || '';
  let cal = null;
  try { cal = calId ? CalendarApp.getCalendarById(calId) : CalendarApp.getDefaultCalendar(); } catch (e) { cal = null; }
  return { to, calId, cal, calName: cal ? cal.getName() + (calId ? '（' + calId + '）' : '（預設日曆）') : '找不到日曆「' + calId + '」' };
}
function plan_() {
  const today = today_();
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sh = ss.getSheetByName(TAB_ITEMS);
  if (!sh) throw new Error('找不到「' + TAB_ITEMS + '」分頁，請先打開履約助手網頁讓它建立資料。');
  const values = sh.getDataRange().getValues();
  const head = values.shift().map(String);
  const col = name => { const i = head.indexOf(name); if (i < 0) throw new Error('「' + TAB_ITEMS + '」缺少欄位：' + name); return i; };
  const C = { id: col('契約基準ID'), caseName: col('案件'), name: col('項目'), type: col('類型'), date: col('基準日'), kind: col('日期種類'), em: col('Email通知日'), ca: col('行事曆通知日'), url: col('資料連結') };
  const done = sentSet_();
  const oldest = shift_(today, -SKIP_OLDER_DAYS);
  const email = [], calendar = [];
  values.forEach(r => {
    const x = { id: String(r[C.id]).trim(), caseName: String(r[C.caseName]), name: String(r[C.name]), type: String(r[C.type]), date: ymd_(r[C.date]), kind: String(r[C.kind]), url: String(r[C.url]) };
    if (!x.id || !x.date || x.date < oldest) return;
    const em = ymd_(r[C.em]), ca = ymd_(r[C.ca]);
    if (em && em <= today && !done.has(x.id + '|email')) email.push(x);
    if (ca && ca <= today && !done.has(x.id + '|calendar')) calendar.push(x);
  });
  email.sort((a, b) => a.date.localeCompare(b.date));
  return { today, email, calendar };
}

function logSheet_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(TAB_LOG);
  if (!sh) {
    sh = ss.insertSheet(TAB_LOG);
    sh.getRange('A:G').setNumberFormat('@');
    sh.getRange(1, 1, 1, 7).setValues([['通知時間', '契約基準ID', '方式', '案件', '項目', '基準日', '結果']]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function sentSet_() {
  const vals = logSheet_().getDataRange().getValues().slice(1);
  return new Set(vals.map(r => String(r[1]).trim() + '|' + String(r[2]).trim()));
}

function record_(sh, x, way, result) {
  sh.appendRow([Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), x.id, way, x.caseName, x.name, x.date, result]);
}

function line_(x, today) {
  const diff = Math.round((new Date(x.date + 'T00:00:00+08:00') - new Date(today + 'T00:00:00+08:00')) / 864e5);
  const when = diff > 0 ? '還有 ' + diff + ' 天' : diff === 0 ? '就是今天' : (x.kind === '期限' ? '已逾期 ' + (-diff) + ' 天' : '推算日已過 ' + (-diff) + ' 天，請確認進度或更新推算日期');
  return x.caseName + '｜' + x.name + '｜' + x.kind + ' ' + rocSlash_(x.date) + '（' + when + '）' + (x.url ? '\n  ' + x.url : '');
}

function title_(x) { return '[' + x.kind + ']' + x.caseName + ' ' + x.name; }

function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }

function shift_(iso, days) {
  const d = new Date(iso + 'T12:00:00+08:00');
  d.setDate(d.getDate() + days);
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}

// 試算表的日期可能是文字或日期物件，一律轉成 yyyy-MM-dd
function ymd_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const s = String(v || '').trim();
  const m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}

function rocSlash_(iso) { return (+iso.slice(0, 4) - 1911) + '/' + +iso.slice(5, 7) + '/' + +iso.slice(8, 10); }
function rocCompact_(iso) { return String(+iso.slice(0, 4) - 1911) + iso.slice(5, 7) + iso.slice(8, 10); }

  return { setup: setup, previewToday: previewToday, runDaily: runDaily, refreshCalendars: refreshCalendars };
})();
/** 開始每天早上自動通知（只要執行一次） */
function gwNotifySetup() { GW_NOTIFY.setup(); }
/** 預覽今天會通知哪些項目（不會真的發送） */
function gwNotifyPreview() { GW_NOTIFY.previewToday(); }
/** 每天自動執行的那一支（不用手動執行） */
function gwNotifyDaily() { GW_NOTIFY.runDaily(); }

// ======================== 四、網頁本體（由正式版「履約助手.html」v76.3 產生）========================
const GW_HTML = `<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>



<title>履約助手國網版</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@600;700&family=IBM+Plex+Mono:wght@400;500&family=DotGothic16&display=swap">
<style>
/* 版面：上方固定列（選單鈕、標誌、民國日期）＋可收合的左側選單（案件、功能）＋主欄（案件列表或功能頁）。
   案件列表是分組表格：一個表頭，每個案件一個有代表色的區塊，往下展開 案件 → 階段 → 小項。 */
:root{
  --bg:#ECEFF4; --surface:#FFFFFF; --ink:#111827; --muted:#374151; --faint:#5B6472; --line:#D3D9E2; --hover:#F5F7FA; --head:#E2E7EF;
  --accent:#1F4BA5; --accent-soft:#E2EAF8; --err:#B42318; --err-soft:#FDECEA;
  --s-done:#1E8A55; --s-run:#2563C9; --s-warn:#C2410C; --s-todo:#6B7280; --s-acc:#B7791F; --s-new:#8B95A3; --on-solid:#FFFFFF;
  --c1:#6D3FD4; --c2:#0E8A7A; --c3:#D9641E; --c4:#C0307A; --c5:#2F6FB5; --c6:#7A8494; --ok-bg:#DFF3E7; --ok-fg:#14633D; --run-bg:#E0EAFB; --run-fg:#1D4FA8;
  --f-display:"Noto Serif TC","Songti TC","PMingLiU",serif;
  --f-body:"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif;
  --f-mono:"IBM Plex Mono",ui-monospace,"SFMono-Regular",Menlo,monospace;
  --r:10px;
}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){
  --bg:#0D1117; --surface:#161C25; --ink:#F1F4F8; --muted:#C9D1DC; --faint:#9AA5B4; --line:#2C3644; --hover:#1C2430; --head:#202938;
  --accent:#93B4F0; --accent-soft:#1E2B43; --err:#F28B82; --err-soft:#3A1E1C;
  --s-done:#23915C; --s-run:#3B73D6; --s-warn:#D0561F; --s-todo:#5E6878; --s-acc:#B98221; --s-new:#4F5967; --on-solid:#FFFFFF;
  --c1:#9A76F0; --c2:#2FB8A4; --c3:#F08A45; --c4:#E2609F; --c5:#5B9BE0; --c6:#8E99AA; --ok-bg:#163A27; --ok-fg:#8EE0B4; --run-bg:#1B2C4A; --run-fg:#A8C5F5; color-scheme:dark}}
:root[data-theme="dark"]{
  --bg:#0D1117; --surface:#161C25; --ink:#F1F4F8; --muted:#C9D1DC; --faint:#9AA5B4; --line:#2C3644; --hover:#1C2430; --head:#202938;
  --accent:#93B4F0; --accent-soft:#1E2B43; --err:#F28B82; --err-soft:#3A1E1C;
  --s-done:#23915C; --s-run:#3B73D6; --s-warn:#D0561F; --s-todo:#5E6878; --s-acc:#B98221; --s-new:#4F5967; --on-solid:#FFFFFF;
  --c1:#9A76F0; --c2:#2FB8A4; --c3:#F08A45; --c4:#E2609F; --c5:#5B9BE0; --c6:#8E99AA; --ok-bg:#163A27; --ok-fg:#8EE0B4; --run-bg:#1B2C4A; --run-fg:#A8C5F5; color-scheme:dark}

*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font-family:var(--f-body);font-size:16px;line-height:1.6}
.wrap{max-width:1280px;width:100%;min-width:0;margin:0 auto;padding-block:22px 56px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));display:grid;gap:24px}
.num{font-family:var(--f-mono);font-variant-numeric:tabular-nums}
h1,h2{font-family:var(--f-display);text-wrap:balance;margin:0;font-weight:700}
h2{font-size:20px;letter-spacing:.02em}
.eyebrow{font-size:14px;letter-spacing:.12em;color:var(--muted)}
button,input{font:inherit;color:inherit}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}

/* 上方列與左側選單 */
:root{--tb:64px;--side:264px}
.topbar{position:sticky;top:0;z-index:16;height:var(--tb);display:flex;align-items:center;gap:6px;padding:0 max(12px,env(safe-area-inset-right,0px)) 0 max(8px,env(safe-area-inset-left,0px));background:var(--surface);border-bottom:1px solid var(--line)}
.menu-btn{flex:none;width:46px;height:46px;border:0;border-radius:50%;background:transparent;display:grid;place-items:center;cursor:pointer;color:var(--muted)}
.menu-btn:hover{background:var(--hover);color:var(--ink)}
.menu-btn svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.brand{min-width:0;margin-left:2px;font-size:23px;letter-spacing:.06em;line-height:1.2;white-space:nowrap}
.brand-btn{display:flex;align-items:center;gap:10px;border:0;background:transparent;padding:4px 10px 4px 4px;border-radius:10px;cursor:pointer;font:inherit;letter-spacing:inherit;color:inherit}
.brand-btn:hover{background:var(--hover)}
.logo{width:38px;height:38px;flex:none}
.today{margin-left:auto;text-align:right;display:grid;gap:0;justify-items:end;min-width:0}
.today .d{font-family:var(--f-display);font-size:17px;line-height:1.3}
.today .s{color:var(--muted);font-size:13px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.version{font-family:var(--f-mono);font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:6px;padding:0 7px;background:var(--surface)}
.shell{display:grid;grid-template-columns:var(--side) minmax(0,1fr);align-items:start}
body.nav-off .shell{grid-template-columns:minmax(0,1fr)}
body.nav-off .side{display:none}
.side{position:sticky;top:var(--tb);height:calc(100vh - var(--tb));height:calc(100dvh - var(--tb));overflow-y:auto;padding:14px 12px 28px 0;padding-left:env(safe-area-inset-left,0px);background:var(--bg);border-right:1px solid var(--line)}
.nav-h{font-size:13px;letter-spacing:.12em;color:var(--faint);padding:16px 20px 6px;font-weight:500}
.nav-i{display:flex;align-items:center;gap:14px;width:100%;min-height:44px;border:0;background:transparent;text-align:left;padding:8px 14px 8px 22px;border-radius:0 999px 999px 0;cursor:pointer;font-size:15px;color:var(--ink)}
.nav-i:hover{background:var(--hover)}
.nav-i[aria-current="page"]{background:var(--accent-soft);color:var(--accent);font-weight:700}
.nav-i svg{width:22px;height:22px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
#nav-cases .nav-i{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#nav-cases .nav-i.drag{position:relative;z-index:2;background:var(--surface);box-shadow:0 4px 14px rgb(0 0 0 / .28);cursor:grabbing;border-radius:999px}
.nav-dot{width:12px;height:12px;margin:0 5px;border-radius:50%;background:var(--cc);flex:none}
.nav-i .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nav-i .c{font-family:var(--f-mono);font-size:12px;color:var(--faint);font-weight:400}
.nav-i .w{width:8px;height:8px;border-radius:50%;background:var(--s-warn);flex:none}
.nav-note{padding:6px 20px 6px 22px;font-size:14px;color:var(--faint)}
.nav-sep{height:1px;background:var(--line);margin:12px 16px 2px 22px}
.scrim{position:fixed;inset:var(--tb) 0 0 0;background:rgb(0 0 0 / .35);z-index:13}
.back{margin-bottom:6px}
@media (max-width:900px){
  .shell{grid-template-columns:minmax(0,1fr)}
  .side{display:none;position:fixed;left:0;top:var(--tb);z-index:14;width:min(300px,86vw);background:var(--surface);box-shadow:0 8px 28px rgb(0 0 0 / .25)}
  body.nav-open .side{display:block}
  body.nav-off .side{display:none}
  body.nav-open.nav-off .side{display:block}
}
@media (max-width:640px){.today .d{display:none}.brand{font-size:20px}.logo{width:32px;height:32px}}

.sec-top{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.ctl{display:flex;gap:16px;flex-wrap:wrap}
.link{border:0;background:transparent;padding:0;color:var(--accent);cursor:pointer;text-decoration:underline;text-underline-offset:3px;font-size:15px}
.link:disabled{opacity:.5;cursor:default}

/* 案件列表（分組表格） */
.tbl{overflow-x:auto;padding-bottom:4px}
.tbl-in{min-width:820px;display:grid;gap:16px}
.cols{display:grid;grid-template-columns:minmax(300px,1fr) 80px 156px 180px 150px;gap:14px;align-items:center}
.thead{padding:10px 18px 10px 30px;background:var(--head);border:1px solid var(--line);border-radius:8px;font-size:15px;font-weight:700;color:var(--muted)}
.thead span:nth-child(3){text-align:right}
#rows{display:grid;gap:16px}
.grp{background:var(--surface);border:1px solid var(--line);border-radius:10px;overflow:hidden}
.tr{position:relative;padding:12px 18px 12px 30px;border-top:1px solid var(--line)}
.tr::before{content:"";position:absolute;left:10px;top:10px;bottom:10px;width:6px;border-radius:3px;background:var(--cc)}
.tr.lv1{border-top:0;cursor:pointer;background:color-mix(in srgb,var(--cc) 9%,var(--surface));padding-block:14px}
.tr.lv1:hover{background:color-mix(in srgb,var(--cc) 14%,var(--surface))}
.tr.lv2{cursor:pointer;padding-left:50px}
.tr.lv2::before{opacity:.55}
.tr.lv2:hover{background:var(--hover)}
.tr.lv3{padding-left:86px;padding-block:9px;font-size:15px;background:color-mix(in srgb,var(--bg) 40%,var(--surface))}
.tr.lv3::before{opacity:.25}
.tr.oth .nm-t a,.tr.oth .nm-t .item-btn{color:var(--muted)}
.item-btn{border:0;background:transparent;padding:0;margin:0;text-align:left;color:inherit;cursor:pointer;font:inherit}
.item-btn:hover{text-decoration:underline;text-underline-offset:3px}
button.step{font:inherit;text-align:left;cursor:pointer;border:0;background:transparent}
.done-dlg{border:1px solid var(--line);border-radius:12px;padding:0;background:var(--surface);color:var(--ink);width:min(420px,calc(100% - 32px))}
.done-dlg::backdrop{background:rgb(0 0 0 / .4)}
.dd-b{padding:18px 20px 20px;display:grid;gap:12px}
.done-dlg{position:fixed}
.dd-b h3{margin:0;padding-right:36px;font-size:17px;font-weight:700;overflow-wrap:anywhere}
.dd-x{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:var(--muted);cursor:pointer;display:grid;place-items:center}
.dd-x:hover{background:var(--hover);color:var(--ink)}
.dd-x svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}
#dd-ok.armed{background:var(--s-warn);border-color:var(--s-warn)}
/* 小項視窗的選項 */
.dd-opts{display:grid;gap:8px}
.dd-opt{display:grid;gap:2px;text-align:left;padding:12px 14px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:inherit;font:inherit;cursor:pointer}
.dd-opt:hover{border-color:var(--accent);background:var(--accent-soft)}
.dd-opt b{font-weight:700;font-size:16px}
.dd-opt small{color:var(--muted);font-size:14px}
.dd-hist{display:grid;gap:8px;margin-top:-2px}
.dh-i{border:1px solid var(--line);border-radius:8px;padding:10px 14px;background:var(--bg)}
.dh-i>b{font-size:15px}
.dh-i dl{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin:6px 0 0;font-size:14px}
.dh-i dt{color:var(--muted)}
.dh-i dd{margin:0;word-break:break-all}
.done-dlg.wide{width:min(900px,calc(100% - 32px))}
/* 擬好的草稿畫面（放大的視窗） */
.done-dlg.wide.big{width:min(1280px,calc(100% - 32px));max-height:calc(100dvh - 32px)}
.done-dlg.big .dd-b h3{font-size:20px}
.done-dlg.big #dd-eng textarea.mt-ta{font-size:18px;line-height:1.85;min-height:calc(100dvh - 300px);padding:14px 18px}
.done-dlg.big #dd-eng .btn.sm{font-size:17px;padding:9px 18px}
.done-dlg.big .att-path,.done-dlg.big .att-ol{font-size:17px}
.acc{display:grid;gap:12px}
.acc textarea{font:inherit;font-size:15px;line-height:1.7;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:10px 12px;min-height:300px;width:100%;resize:vertical}
.acc-att{margin:0;padding:0;list-style:none;display:grid;gap:4px;font-size:15px}
.acc-att li{display:flex;gap:8px;align-items:baseline;overflow-wrap:anywhere}
.acc-att li::before{flex:none;font-weight:700;content:"✓";color:var(--s-done)}
.acc-att li.bad::before{content:"!";color:var(--s-warn)}
.acc-att small{color:var(--muted)}
.acc-miss{margin:0;padding:10px 12px 10px 30px;border-radius:8px;background:color-mix(in srgb,var(--s-warn) 9%,var(--surface));font-size:14px;color:var(--ink);display:grid;gap:2px}
/* 送公務端製作的附件清單 */
.att-box{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:14px 18px;display:grid;gap:8px}
.att-box h2{font-size:19px;display:inline}
.att-wrap>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px}
.att-wrap>summary::-webkit-details-marker{display:none}
.att-wrap>summary::before{content:"";width:0;height:0;border-left:6px solid var(--muted);border-top:5px solid transparent;border-bottom:5px solid transparent;transition:transform .15s}
.att-wrap[open]>summary::before{transform:rotate(90deg)}
.att-wrap>summary .num{color:var(--faint);font-size:14px}
.att-wrap>.att-list{margin-top:8px}
.att-list{display:grid}
.att-job+.att-job{border-top:1px solid var(--line)}
.att-job summary{display:flex;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer;padding:8px 0;list-style:none}
.att-job summary::-webkit-details-marker{display:none}
.att-job summary .num{color:var(--faint);font-size:14px}
.att-where{display:grid;gap:2px;padding:10px 12px;border-radius:8px;background:var(--accent-soft)}
.att-where b{font-size:14px;color:var(--accent)}
.att-path{font-size:15px;font-weight:700;overflow-wrap:anywhere}
.att-ol{margin:8px 0 10px;padding-left:4px;list-style:none;display:grid;gap:2px;font-size:15px}
.att-ol li.self,.att-ol li.bad{color:var(--s-warn)}
.att-ol li.got small{color:var(--s-done)}
.att-tip{font-size:14px;color:var(--muted);margin-top:6px}
.att-ol small{font-size:13px}
.att-note{display:grid}
.acc-st{font-size:15px;padding:10px 12px;border-radius:8px;background:var(--bg);white-space:pre-wrap;overflow-wrap:anywhere}
/* 擬稿視窗裡的欄位與草稿框 */
.acc .field input,.acc .field select{padding:7px 10px}
.acc .field textarea{font:inherit;font-size:15px;line-height:1.6;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:8px 10px;min-height:0;width:100%;resize:vertical}
.acc textarea.mt-ta{min-height:300px}
/* 擬稿進度條（淺底那一條由左往右填滿） */
.acc-st.pg{position:relative;overflow:hidden;display:flex;gap:12px;align-items:baseline;justify-content:space-between}
.acc-st.pg>i{position:absolute;inset:0 auto 0 0;background:color-mix(in srgb,var(--accent) 28%,var(--bg));transition:width .4s ease}
.acc-st.pg>span,.acc-st.pg>b{position:relative}
.acc-st.pg>b{font-family:var(--f-mono);font-weight:500;color:var(--accent);flex:none}
@media (prefers-reduced-motion:reduce){.acc-st.pg>i{transition:none}}
.tr.sep{border-top:2px solid var(--faint)}
.tr.rv{display:grid;grid-template-columns:minmax(0,1fr) 150px;gap:14px;align-items:center}
.chain{display:flex;align-items:stretch;gap:8px;flex-wrap:wrap;margin-top:8px}
.step{display:grid;gap:2px;border-radius:8px;padding:7px 12px;min-width:160px;text-decoration:none;color:inherit}
.step b{font-weight:700;font-size:15px}
.step .sd,.chain>.sd{font-size:14px}
.step.g{background:var(--ok-bg);color:var(--ok-fg)}
.step.b{background:var(--run-bg);color:var(--run-fg)}
.step.n{background:var(--surface);border:1px solid var(--line);color:var(--muted)}
.step.n b{color:var(--ink)}
.step.dr,.item-btn.dr{box-shadow:inset 0 0 0 2px #2f8f57}
.item-btn.dr{border-radius:6px;padding:2px 6px}
.step:hover{outline:2px solid var(--cc);outline-offset:1px}
.chain .arr{align-self:center;color:var(--faint);font-size:18px}
.nm{display:flex;gap:10px;align-items:flex-start;min-width:0}
.chev{flex:none;width:20px;height:20px;display:grid;place-items:center;margin-top:4px;color:var(--muted);transition:transform .15s}
.chev svg{width:11px;height:11px;fill:currentColor}
[aria-expanded="true"] > .nm .chev{transform:rotate(90deg)}
.nm-t{min-width:0}
.nm-t a{color:inherit;text-decoration:none}
.nm-t a:hover{text-decoration:underline;text-underline-offset:3px}
.case-pill{display:inline-block;background:var(--cc);color:var(--on-solid);font-weight:700;font-size:17px;padding:1px 12px;border-radius:999px}
.lv2 .nm-t b{font-weight:700}
.nm-t small{display:block;color:var(--muted);font-size:14px;overflow-wrap:anywhere;margin-top:2px}
.cnt{font-family:var(--f-mono);font-size:13px;color:var(--muted);margin-left:8px}
.vendor{font-size:15px;color:var(--muted)}
.amt{text-align:right;font-size:15px}
.amt.dim{color:var(--faint)}
.prog{display:grid;grid-template-columns:minmax(0,1fr) 44px;gap:8px;align-items:center}
.prog .t{height:9px;border-radius:5px;background:var(--line);overflow:hidden}
.prog .t i{display:block;height:100%;border-radius:5px;background:var(--s-done)}
.prog span{font-size:14px;text-align:right;font-weight:500}
.pill{display:inline-block;font-size:14px;padding:2px 11px;border-radius:999px;white-space:nowrap;font-weight:700;justify-self:start;color:var(--on-solid)}
.p-done{background:var(--s-done)} .p-run{background:var(--s-run)} .p-warn{background:var(--s-warn)}
.p-todo{background:var(--s-todo)} .p-acc{background:var(--s-acc)} .p-new{background:var(--s-new)}
.tag{font-size:12px;padding:0 6px;border-radius:4px;border:1px solid var(--faint);color:var(--muted);font-weight:500}
.tag.due{border-color:var(--accent);color:var(--accent)}
.flag{color:var(--s-warn);font-weight:700}
.empty-row{position:relative;padding:14px 18px 16px 50px;color:var(--muted);font-size:15px;border-top:1px solid var(--line)}
.state{padding:22px 20px;background:var(--surface);border:1px solid var(--line);border-radius:10px;color:var(--muted)}
.state.err{color:var(--err);background:var(--err-soft);border-color:transparent}
.foot-note{font-size:14px;color:var(--faint);margin-top:10px}
/* 案件頁標題區 */
.tr.lv1.big{padding-block:20px 18px}
.tr.lv1.big .case-pill{font-size:20px;padding:2px 14px}
.case-info{display:grid;gap:3px;margin:12px 0 4px;font-size:15px}
.case-info>div{display:flex;gap:14px;align-items:baseline}
.case-info dt{flex:none;width:5.5em;font-size:14px;color:var(--faint)}
.case-info dd{margin:0;min-width:0;overflow-wrap:anywhere}
.cdot{width:16px;height:16px;border-radius:50%;border:2px solid var(--surface);box-shadow:0 0 0 1px var(--line);padding:0;margin-left:10px;vertical-align:-2px;cursor:pointer}
.cdot:hover{box-shadow:0 0 0 2px var(--cc)}
.next-node{margin:16px 0 6px;font-size:17px;font-weight:700;color:var(--ink)}
.case-info .link{font-size:15px}
.case-info .dim{color:var(--faint)}
.ed-btn{font:inherit;color:inherit;background:transparent;border:1px dashed transparent;border-radius:8px;padding:4px 6px;margin:-5px -7px;cursor:pointer;text-align:inherit}
.ed-btn:hover{border-color:var(--accent);background:var(--surface)}
.sw{display:inline-block;width:14px;height:14px;border-radius:4px;vertical-align:-2px;margin-right:6px}
.sw.big{width:34px;height:34px;border-radius:8px;border:2px solid transparent;cursor:pointer;margin:0;padding:0}
.sw.big.on{border-color:var(--ink);box-shadow:0 0 0 2px var(--surface) inset}
.cs-pal{display:flex;flex-wrap:wrap;gap:8px}
.cs-body{display:grid;gap:8px;max-height:min(60vh,520px);overflow:auto}
.cs-row{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:15px}
.cs-row>span:first-child{display:grid;min-width:0}
.cs-row small{font-size:13px;color:var(--muted);overflow-wrap:anywhere}
.cs-row input[type=number]{width:150px;flex:none;text-align:right;font:inherit;font-family:var(--f-mono);padding:6px 10px;border:1px solid var(--faint);border-radius:8px;background:var(--surface);color:var(--ink)}
.cs-pct{display:flex;align-items:center;gap:6px;flex:none}
.cs-pct input[type=number]{width:90px}
.cs-row input[type=text]{width:min(320px,60%);flex:none;font:inherit;padding:6px 10px;border:1px solid var(--faint);border-radius:8px;background:var(--surface);color:var(--ink)}
.cs-row.cs-end{justify-content:flex-end}
.cs-row input[type=color]{width:60px;height:36px;border:1px solid var(--line);border-radius:8px;padding:2px;background:var(--surface)}
.cs-sum{margin:4px 0 0;font-size:15px;color:var(--muted)}

/* 表單欄位與功能頁共用 */
.field{display:grid;gap:6px}
.field>span{font-size:15px;color:var(--muted);font-weight:500}
select,input[type=text],input[type=date]{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:8px 12px;width:100%}
.check{display:flex;gap:10px;align-items:flex-start;font-size:15px;color:var(--muted)}
.check input{width:18px;height:18px;margin-top:4px;accent-color:var(--accent);flex:none}
.btns{display:flex;gap:10px;flex-wrap:wrap}
.btn{font-size:16px;font-weight:700;border-radius:8px;padding:9px 18px;cursor:pointer;border:1px solid var(--accent);background:var(--accent);color:var(--surface)}
.btn.ghost{background:transparent;color:var(--accent)}
.btn:disabled{opacity:.5;cursor:default}
.log{margin:0;padding:12px 14px;list-style:none;display:grid;gap:6px;background:var(--bg);border-radius:8px;font-size:15px}
.log li{display:flex;gap:8px;align-items:baseline}
.log li::before{content:"·";color:var(--faint);font-weight:700}
.log li.ok::before{content:"✓";color:var(--s-done)}
.log li.bad{color:var(--err)}
.log li.bad::before{content:"✕";color:var(--err)}
.log li.run::before{content:"…";color:var(--accent)}
.notes{margin:0;padding-left:20px;color:var(--muted);font-size:15px}
.hint-err{color:var(--err);font-size:15px}
.nm-t.wide{display:flex;justify-content:space-between;align-items:baseline;gap:16px}
.nm-t.wide .amt{flex:none;white-space:nowrap}
.cfm-i{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-top:1px solid var(--line);cursor:pointer}
.cfm-i:hover{background:var(--hover)}
.cfm-i input{width:18px;height:18px;margin-top:4px;accent-color:var(--accent);flex:none}
.cfm-i small{display:block;color:var(--muted);font-size:14px;overflow-wrap:anywhere}

/* 進度對帳 */
.nav-cta{display:inline-flex;align-items:center;gap:12px;margin:6px 0 14px 14px;padding:12px 22px 12px 18px;min-height:52px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--accent);font-size:17px;font-weight:700;cursor:pointer;box-shadow:0 1px 2px rgb(0 0 0 / .2),0 2px 8px rgb(0 0 0 / .12)}
.nav-cta:hover{box-shadow:0 2px 4px rgb(0 0 0 / .22),0 6px 14px rgb(0 0 0 / .14)}
.nav-cta[aria-current="page"]{background:var(--accent-soft)}
.nav-cta svg{width:26px;height:26px;flex:none;fill:none;stroke:var(--s-warn);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.nav-cta .bd,.sync-hd .bd{font-family:var(--f-mono);font-size:12px;min-width:24px;padding:0 7px;border-radius:999px;background:var(--s-warn);color:var(--on-solid);text-align:center;font-weight:700;line-height:20px}
.sync-card{--cc:var(--s-warn);background:var(--surface);border:1px solid var(--line);border-radius:10px;overflow:hidden}
.sync-hd{position:relative;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 18px 14px 30px;cursor:pointer;background:color-mix(in srgb,var(--cc) 9%,var(--surface))}
.sync-hd:hover{background:color-mix(in srgb,var(--cc) 14%,var(--surface))}
.sync-hd::before{content:"";position:absolute;left:10px;top:10px;bottom:10px;width:6px;border-radius:3px;background:var(--cc)}
.sync-hd[aria-expanded="true"] .chev{transform:rotate(90deg)}
.sync-hd .chev{margin-top:0}
.sync-hd>svg{width:24px;height:24px;flex:none;fill:none;stroke:var(--cc);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.sync-hd h2{font-size:19px}
.sync-hd .link{margin-left:auto}
.sync-body{padding:16px 18px 18px;border-top:1px solid var(--line);background:color-mix(in srgb,var(--bg) 40%,var(--surface))}
.sub-t{color:var(--muted);font-size:15px}
.sync-list{display:grid;gap:14px}
.scard{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:16px 18px;display:grid;gap:12px}
.scard.nomatch{border-color:var(--s-warn)}
.s-head{display:flex;gap:10px;flex-wrap:wrap;align-items:baseline;font-size:14px;color:var(--muted)}
.s-path{overflow-wrap:anywhere;min-width:0}
.s-path b{color:var(--ink);font-weight:700;font-size:15px}
.s-ai{font-size:16px;display:flex;gap:8px;align-items:baseline}
.s-lab{flex:none;font-size:12px;padding:0 7px;border-radius:4px;background:var(--accent-soft);color:var(--accent);font-weight:700}
.s-more summary{cursor:pointer;color:var(--accent);font-size:14px;width:max-content}
.s-more dl{margin:8px 0 0;display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px;font-size:14px;padding:10px 12px;background:var(--bg);border-radius:8px}
.s-more dt{color:var(--faint)}
.s-more dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
.s-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.s-fields label{display:grid;gap:4px;font-size:13px;color:var(--faint);font-weight:500}
.s-fields select,.s-fields input{padding:6px 10px;font-size:15px}
.s-fields .ed select,.s-fields .ed input{background:color-mix(in srgb,var(--s-acc) 14%,var(--surface));border-color:var(--s-acc)}
.s-note{font-size:14px;color:var(--s-warn)}
.s-note.dim{color:var(--faint)}
.s-fill{display:grid;gap:6px;padding:10px 12px;border-radius:8px;background:var(--bg)}
.s-fill>b{font-size:14px;color:var(--muted)}
.s-fill label{display:flex;gap:10px;align-items:flex-start;font-size:15px;cursor:pointer}
.s-fill input[type=checkbox]{width:18px;height:18px;margin-top:4px;accent-color:var(--accent);flex:none}
.s-fill input[type=date]{width:auto;padding:2px 8px;font-size:14px}
.s-fill small{display:block;color:var(--muted);font-size:14px;overflow-wrap:anywhere}
.btn.sm{font-size:15px;padding:6px 14px}
.s-done{background:var(--ok-bg);color:var(--ok-fg);border-radius:8px;padding:8px 12px;font-size:15px}
.s-done.ign{background:var(--bg);color:var(--muted)}
.s-err{color:var(--err);font-size:15px}
.draft{display:grid;gap:8px}
.draft textarea{font:inherit;font-size:15px;line-height:1.7;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:10px 12px;min-height:220px;width:100%;resize:vertical}
.s-dopt{display:grid;gap:8px;padding:10px 12px;border-radius:8px;background:var(--bg)}
.s-dopt>b{font-size:14px;color:var(--muted)}
.s-dopt label{display:grid;gap:4px;font-size:13px;color:var(--faint);font-weight:500}
.s-dopt select,.s-dopt input{padding:6px 10px;font-size:15px}
.s-dopt textarea{font:inherit;font-size:15px;line-height:1.6;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:8px 10px;min-height:84px;width:100%;resize:vertical}
.s-dopt .row{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
.btn.del{border-color:var(--err);color:var(--err);background:transparent}

/* 採購單位例稿異動（紅色卡片，排在進度對帳最上面） */
.tcard{border:2px solid var(--err);background:color-mix(in srgb,var(--err) 6%,var(--surface))}
.t-lab{flex:none;font-size:12px;padding:0 8px;border-radius:4px;background:var(--err);color:var(--surface);font-weight:700}
.t-what{font-size:16px;font-weight:700;color:var(--err)}
.t-diff{margin:0;padding:10px 14px;border-radius:8px;background:var(--surface);border:1px solid color-mix(in srgb,var(--err) 30%,var(--line));font-size:15px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.t-diff.dim{color:var(--faint)}
.btn.red{background:var(--err);border-color:var(--err);color:var(--surface)}
.nav-cta .bd.red,.sync-hd .bd.red{background:var(--err);color:var(--surface)}

/* 契約外事項 */
.ev-top{display:flex;gap:6px 10px;align-items:baseline;flex-wrap:wrap}
.ev-top b{font-weight:700}
.ev-top small{color:var(--muted);font-size:14px}
.ev-log{margin:6px 0 0;padding:0;list-style:none;display:grid;gap:2px;font-size:14px}
.ev-log li{display:grid;grid-template-columns:76px minmax(0,1fr);gap:10px}
.ev-log .num{color:var(--faint)}
.ev-log small{color:var(--faint);overflow-wrap:anywhere}
.ev-acts{margin-top:6px}
.ev-acts .link{font-size:14px}
.s-x{display:grid;gap:10px;padding:12px;border-radius:8px;background:var(--bg)}
.s-x .check{font-size:15px;color:var(--ink);align-items:center;cursor:pointer;width:max-content;max-width:100%}
.s-x .check input{margin-top:0}

.toast{position:fixed;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:var(--ink);color:var(--surface);padding:10px 18px;border-radius:8px;font-size:15px;z-index:20;max-width:calc(100% - 32px)}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}

/* 新案解析：一條垂直路徑串起四個步驟卡，節點用標誌的菱形（完成＝實心藍、目前＝空心綠、未到＝淡灰），目前這一步的卡加藍框 */
.pp-h{margin-bottom:18px}
.pp-h h2{font-size:26px;letter-spacing:.04em}
.pp{display:grid;gap:18px;max-width:1080px}
.stp{display:grid;grid-template-columns:44px minmax(0,1fr);gap:14px;position:relative}
.stp::before{content:"";position:absolute;left:21px;top:30px;bottom:-26px;width:2px;background:var(--line)}
.stp.end::before{display:none}
.stp.done::before{background:var(--accent)}
.node{position:relative;z-index:1;width:44px;height:44px;display:grid;place-items:center;margin-top:8px}
.node i{width:20px;height:20px;transform:rotate(45deg);border-radius:3px;background:var(--surface);border:2px solid var(--line)}
.stp.done .node i{background:var(--accent);border-color:var(--accent)}
.stp.on .node i{border-color:var(--s-done);border-width:3px;box-shadow:0 0 0 5px color-mix(in srgb,var(--s-done) 18%,transparent)}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);min-width:0;overflow:hidden;transition:border-color .2s,box-shadow .2s}
.stp.on .card{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent),0 6px 18px rgb(31 75 165 / .08)}
.card-h{display:flex;align-items:baseline;gap:14px;padding:14px 20px;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--head) 55%,var(--surface))}
.card-h .k{font-family:var(--f-mono);font-size:12px;letter-spacing:.14em;color:var(--faint);font-weight:500}
.stp.on .card-h .k{color:var(--accent)}
.stp.done .card-h .k{color:var(--s-done)}
.card-h h3{margin:0;font-family:var(--f-display);font-size:19px;letter-spacing:.02em}
.card-b{padding:18px 20px 20px;display:grid;gap:16px}
@media (max-width:560px){.stp{grid-template-columns:28px minmax(0,1fr);gap:8px}.node{width:28px}.node i{width:14px;height:14px}.stp::before{left:13px}.card-h,.card-b{padding-left:14px;padding-right:14px}}
.grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}
.pp input[type=number]{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:8px 12px;width:100%;min-width:0}
.pp input.bad{border-color:var(--err);background:var(--err-soft)}
.pp .check{align-items:center;width:max-content;max-width:100%;cursor:pointer}
.pp .check input{margin-top:0}
.drop{position:relative;display:flex;gap:16px;align-items:center;padding:18px 20px;border:1px dashed var(--faint);border-radius:8px;background:var(--bg);cursor:pointer}
.drop:hover,.drop.over{border-color:var(--accent);background:var(--accent-soft)}
.drop .ic{flex:none;width:44px;height:44px;border-radius:10px;background:var(--surface);border:1px solid var(--line);display:grid;place-items:center}
.drop svg{width:24px;height:24px;fill:none;stroke:var(--accent);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.drop b{display:block;font-weight:700}
.drop small{display:block;font-size:14px;color:var(--muted)}
.drop .pick{margin-left:auto;font-size:14px;color:var(--accent);font-weight:500;white-space:nowrap}
.drop input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.pf-files{margin:0;padding:0;list-style:none;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.pf-files:empty{display:none}
.pf-file{display:grid;grid-template-columns:30px minmax(0,1fr) 200px 30px;gap:12px;align-items:center;padding:8px 12px;border-top:1px solid var(--line)}
.pf-file:first-child{border-top:0}
@media (max-width:560px){.pf-file{grid-template-columns:30px minmax(0,1fr) 30px}.pf-file .pf-cls{grid-column:2/4}}
.pf-ext{width:28px;height:34px;border-radius:4px;display:grid;place-items:end center;padding-bottom:3px;font-family:var(--f-mono);font-size:9px;font-weight:500;color:var(--on-solid);background:var(--faint);clip-path:polygon(0 0,70% 0,100% 24%,100% 100%,0 100%)}
.pf-ext.pdf{background:#C4372B}.pf-ext.docx,.pf-ext.doc{background:#2B63C4}.pf-ext.xlsx,.pf-ext.xls{background:#1E7D46}
.pf-fn{font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pf-cls select{padding:5px 10px;font-size:14px;font-weight:500}
.pf-cls select.k-none{color:var(--faint)}
.pf-cls select.k-unknown{border-color:var(--s-warn);background:color-mix(in srgb,var(--s-warn) 10%,var(--surface))}
.pf-wait{font-size:14px;color:var(--accent)}
.pf-wait::after{content:"";animation:pfdots 1s steps(4) infinite}
@keyframes pfdots{0%{content:""}25%{content:"．"}50%{content:"．．"}75%{content:"．．．"}}
.pf-rm{width:30px;height:30px;border:0;border-radius:50%;background:transparent;color:var(--faint);cursor:pointer;font-size:19px;line-height:1}
.pf-rm:hover{background:var(--hover);color:var(--err)}
.pf-need{display:flex;gap:8px;flex-wrap:wrap}
.pf-need span{font-size:14px;padding:2px 11px;border-radius:999px;font-weight:700;background:var(--head);color:var(--faint)}
.pf-need span.ok{background:var(--ok-bg);color:var(--ok-fg)}
.pf-need span.must:not(.ok){background:var(--err-soft);color:var(--err)}
/* 點陣進度條 */
.px{display:grid;justify-items:center;gap:12px;padding:6px 0 4px}
.px-track{position:relative;width:min(560px,100%);padding-top:76px}
.px-sprite{position:absolute;top:0;left:0;width:60px;height:68px;image-rendering:pixelated;transform:translateX(-50%);transition:left .25s linear}
.px-sprite.hop{animation:pxhop .5s steps(2) infinite}
@keyframes pxhop{50%{margin-top:-6px}}
.px-bar{display:grid;grid-template-columns:repeat(40,1fr);gap:3px;padding:5px;border:2px solid var(--accent);border-radius:4px;background:var(--surface);box-shadow:3px 3px 0 var(--accent-soft)}
.px-bar i{aspect-ratio:1;background:var(--head);border-radius:1px}
.px-bar i.on{background:var(--accent)}
.px-bar i.on.alt{background:color-mix(in srgb,var(--accent) 70%,var(--surface))}
.px-bar i.head{animation:pxblink .45s steps(1) infinite}
@keyframes pxblink{50%{background:var(--head)}}
.px-row{display:flex;gap:14px;align-items:baseline;justify-content:center;flex-wrap:wrap}
.px-pct{font-family:"DotGothic16",var(--f-mono);font-size:28px;line-height:1;color:var(--accent)}
.px-msg{font-family:"DotGothic16",var(--f-body);font-size:16px;color:var(--muted)}
@media (prefers-reduced-motion:reduce){.px-sprite.hop,.px-bar i.head,.pf-wait::after{animation:none}}
/* 履約項目確認 */
.rv-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));border:1px solid var(--line);border-radius:8px;overflow:hidden}
.rv-stats div{padding:10px 16px;border-left:1px solid var(--line)}
.rv-stats div:first-child{border-left:0}
.rv-stats small{display:block;font-size:13px;color:var(--faint)}
.rv-stats b{font-family:var(--f-mono);font-size:20px;font-weight:500}
.rv-stats b.warn{color:var(--s-warn)}
.rv-meta summary,.rv-notes summary{cursor:pointer;font-weight:700;font-size:15px;color:var(--muted);width:max-content;max-width:100%}
.rv-meta .grid3{margin-top:12px}
.rv-notes ul{margin:8px 0 0;padding-left:20px;color:var(--muted);font-size:15px;display:grid;gap:4px}
.rv-war{padding:10px 14px;border-radius:8px;background:var(--bg);font-size:15px;overflow-wrap:anywhere}
.rv-tbl{overflow-x:auto}
.rv-in{min-width:760px;display:grid;gap:10px}
.rv-thd,.rv-row{display:grid;grid-template-columns:minmax(240px,1fr) 118px 196px 140px 32px;gap:10px;align-items:center}
.rv-thd{padding:9px 14px 9px 24px;background:var(--head);border:1px solid var(--line);border-radius:8px;font-size:14px;font-weight:700;color:var(--muted)}
.rv-grp{background:var(--surface);border:1px solid var(--line);border-radius:8px;overflow:hidden}
.rv-gh{position:relative;display:flex;align-items:center;justify-content:space-between;padding:8px 14px 8px 24px;background:color-mix(in srgb,var(--cc) 9%,var(--surface))}
.rv-gh::before,.rv-row::before{content:"";position:absolute;left:8px;top:8px;bottom:8px;width:5px;border-radius:3px;background:var(--cc)}
.rv-gh b{display:inline-block;background:var(--cc);color:var(--on-solid);font-size:14px;padding:0 11px;border-radius:999px}
.rv-gh .link{font-size:13px}
.rv-row{position:relative;padding:6px 14px 6px 24px;border-top:1px solid var(--line);font-size:14px}
.rv-row::before{opacity:.35}
.rv-row select,.rv-row input{font:inherit;font-size:14px;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:5px 8px;width:100%;min-width:0}
.rv-row input:hover,.rv-row select:hover{border-color:var(--faint)}
.rv-row.flag{background:color-mix(in srgb,var(--s-warn) 9%,var(--surface))}
.rv-row.flag::before{background:var(--s-warn);opacity:1}
.rv-row.off>*:not(:first-child),.rv-row.off .nmf{opacity:.45}
.rv-row .c{text-align:center}
.why{display:block;font-size:12.5px;color:var(--s-warn);margin-top:2px;font-weight:500}
.why .link{font-size:12.5px;margin-left:8px}
.nmf{display:flex;min-width:0}
.nmf .pre{flex:none;display:flex;align-items:center;padding:0 8px;font-size:14px;font-weight:500;color:var(--muted);background:var(--head);border:1px solid var(--line);border-right:0;border-radius:6px 0 0 6px;white-space:nowrap}
.nmf input{border-radius:0 6px 6px 0}
.dcell{display:flex;align-items:center;gap:5px}
.kind{flex:none;font-size:12px;padding:0 6px;border-radius:4px;border:1px solid var(--faint);color:var(--muted);font-weight:500}
.kind.due{border-color:var(--accent);color:var(--accent)}
.rv-row .amt input{text-align:right;font-family:var(--f-mono)}
.rv-del{border:0;background:transparent;color:var(--faint);cursor:pointer;font-size:18px;width:28px;height:28px;border-radius:50%}
.rv-del:hover{background:var(--hover);color:var(--err)}
/* 完成 */
.pf-fin{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:18px;align-items:start}
@media (max-width:760px){.pf-fin{grid-template-columns:minmax(0,1fr)}}
.tree{margin:0;padding:12px 14px;background:var(--bg);border-radius:8px;font-family:var(--f-mono);font-size:13px;line-height:1.75;white-space:pre;overflow:auto;color:var(--muted);max-height:360px}
.tree:empty{display:none}
.done-card{display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:8px;background:var(--ok-bg);color:var(--ok-fg);font-weight:700}
.done-card canvas{width:40px;height:45px;image-rendering:pixelated;flex:none}

/* 設定期程通知：沿用新案解析的路徑與白卡，四種通知方式各一張卡，開啟的方式節點變實心 */
.nt-h{cursor:pointer;align-items:center;flex-wrap:wrap}
.nt-h input{width:20px;height:20px;accent-color:var(--accent);flex:none;margin:0}
.nt-desc{color:var(--muted);font-size:14px}
.nt-state{margin-left:auto;font-size:13px;font-weight:700;padding:1px 10px;border-radius:999px;background:var(--head);color:var(--faint)}
.stp.done .nt-state{background:var(--ok-bg);color:var(--ok-fg)}
.stp:not(.done) .card-h.nt-h{border-bottom:0}
.nt-chips{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.nt-chip{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:4px 14px 4px 10px;border:1px solid var(--line);border-radius:999px;background:var(--surface);cursor:pointer;font-size:15px}
.nt-chip:hover{border-color:var(--faint)}
.nt-chip input{width:17px;height:17px;accent-color:var(--accent);margin:0;flex:none}
.nt-chip:has(input:checked){border-color:var(--accent);background:var(--accent-soft);color:var(--accent);font-weight:500}
.nt-types{border:1px solid var(--line);border-radius:8px;overflow:hidden}
.nt-type{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;padding:8px 14px;border-top:1px solid var(--line)}
.nt-type:first-child{border-top:0}
.nt-type .check{color:var(--ink);font-weight:500;align-items:flex-start}
.nt-type .check input{margin-top:4px}
.nt-eg{display:block;font-size:13px;line-height:1.4;color:var(--faint);font-weight:400}
.nt-days{display:flex;align-items:center;gap:8px;font-size:15px;color:var(--muted)}
.pp .nt-days input{width:76px;text-align:right;font-family:var(--f-mono)}
.nt-type.off .nt-days{opacity:.5}
.nt-foot{display:flex;gap:14px;align-items:center;flex-wrap:wrap;max-width:1080px;margin-top:18px;padding-left:58px}
.nt-lead{margin:6px 0 0;max-width:1080px}
@media (max-width:560px){.nt-foot{padding-left:36px}}

/* 結案封存：沿用新案解析的路徑與白卡 */
.ar-chk{margin:0;padding:0;list-style:none;display:grid;gap:6px;font-size:15px}
.ar-chk li{display:flex;gap:10px;align-items:baseline;overflow-wrap:anywhere}
.ar-chk li::before{flex:none;font-weight:700}
.ar-chk li.ok::before{content:"✓";color:var(--s-done)}
.ar-chk li.bad{color:var(--s-warn)}
.ar-chk li.bad::before{content:"!";color:var(--s-warn)}
.ar-del{margin:0;padding-left:20px;font-size:15px;color:var(--muted);display:grid;gap:2px}
.ar-row{display:grid;grid-template-columns:150px minmax(0,1fr) 90px minmax(0,1.4fr);gap:12px;padding:8px 14px;border-top:1px solid var(--line);font-size:14px;overflow-wrap:anywhere}
.ar-row:first-of-type{border-top:0}
.ar-row.h{background:var(--head);font-weight:700;color:var(--muted)}
@media (max-width:640px){.ar-row{grid-template-columns:minmax(0,1fr) 80px}.ar-row>:nth-child(1),.ar-row>:nth-child(4){grid-column:1/-1}}
.ar-box{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}
.btn.danger{background:var(--err);border-color:var(--err);color:var(--surface)}
/* 契約變更：沿用新案解析的路徑與白卡 */
.cg-ta{font:inherit;font-size:15px;line-height:1.7;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:10px 12px;min-height:260px;width:100%;resize:vertical}
#cg-body textarea:not(.cg-ta){font:inherit;font-size:15px;line-height:1.6;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:8px 12px;width:100%;resize:vertical}
#cg-body input[type=number]{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:8px 12px;width:100%;min-width:0}
.cg-pre{margin:0;padding:12px 14px;background:var(--bg);border-radius:8px;font-size:15px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.cg-tbl{border:1px solid var(--line);border-radius:8px;overflow:hidden}
.cg-tr{display:grid;grid-template-columns:50px 110px minmax(0,1fr) minmax(0,1fr);gap:10px;padding:8px 12px;border-top:1px solid var(--line);font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
.cg-tr:first-child{border-top:0}
.cg-tr.h{background:var(--head);font-weight:700;color:var(--muted);white-space:normal}
@media (max-width:640px){.cg-tr{grid-template-columns:40px minmax(0,1fr)}.cg-tr>:nth-child(n+3){grid-column:1/-1}}

/* 國網版 */
.nchc-badge{flex:none;font:inherit;font-size:13px;font-weight:700;color:var(--ok-fg);background:var(--ok-bg);border:1px solid var(--ok-fg);border-radius:999px;padding:0 12px;line-height:24px;white-space:nowrap;margin-left:8px;cursor:pointer;max-width:42vw;overflow:hidden;text-overflow:ellipsis}
.nchc-badge.off{color:var(--s-warn);background:transparent;border-color:var(--s-warn)}
#gw-form input[type=password]{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--faint);border-radius:8px;padding:8px 12px;width:100%}
</style>

<header class="topbar">
  <button class="menu-btn" type="button" id="menu-btn" aria-label="顯示或隱藏主選單" aria-controls="side" aria-expanded="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
  <h1 class="brand"><button class="brand-btn" type="button" id="brand-home" title="回到首頁">
      <svg class="logo" viewBox="0 0 48 48" aria-hidden="true">
        <g transform="rotate(-5 21 26)"><path d="M9 8h17l9 9v23a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V11a3 3 0 0 1 3-3z" fill="#E0E7FF" stroke="#3730A3" stroke-width="2" stroke-linejoin="round"/><path d="M26 8v7a2 2 0 0 0 2 2h7z" fill="#FBBF24" stroke="#3730A3" stroke-width="2" stroke-linejoin="round"/><path d="M12 37Q15 28 20 31T28 24" fill="none" stroke="#4F46E5" stroke-width="2.4" stroke-linecap="round"/><rect x="9.6" y="34.6" width="4.8" height="4.8" rx="1" transform="rotate(45 12 37)" fill="#4F46E5"/><rect x="17.6" y="28.6" width="4.8" height="4.8" rx="1" transform="rotate(45 20 31)" fill="#F59E0B"/></g>
        <circle cx="35" cy="14" r="7.5" fill="#10B981" stroke="#fff" stroke-width="2"/><path d="M31.6 14.2l2.4 2.4 4.4-4.8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M42.5 5.5l2-2M44.5 10.5h2.6M38.5 3.2V.8" stroke="#F59E0B" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    <span>履約助手</span>
  </button></h1><button class="nchc-badge off" type="button" id="gw-open" title="國網連線設定">國網版</button>
  <div class="today">
    <div class="d" id="today-label">中華民國</div>
    <div class="s"><span id="updated">正在讀取 試算表…</span><span class="version" title="履約助手版次（更新日期）">v76.9｜2026/12/19 國網版</span></div>
  </div>
</header>
<div class="scrim" id="scrim" hidden></div>

<div class="shell">
<nav class="side" id="side" aria-label="主選單">
  <button class="nav-cta" type="button" data-view="home" data-open-sync><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13.5 6.5 5h11l2.5 8.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 13.5h4.5l1.2 2.2h4.6l1.2-2.2H20"/><path d="m9.5 9.2 1.8 1.8 3.4-3.4"/></svg><span>進度對帳</span><span class="bd" id="sync-count" hidden></span></button>
  <div class="nav-h">案件</div>
  <div id="nav-cases"><div class="nav-note">讀取中…</div></div>
  <div class="nav-sep"></div>
  <div class="nav-h">功能</div>
  <button class="nav-i" type="button" data-view="notify"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg><span class="t">設定期程通知</span></button>
  <button class="nav-i" type="button" data-view="parse"><svg viewBox="1 1 30 30" aria-hidden="true"><path d="M7 3h12l6 6v18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M10 15h12M10 20h12M10 25h7"/><circle cx="23" cy="23" r="5.5"/><path d="M27 27l3 3"/></svg><span class="t">新案解析</span></button>
  <button class="nav-i" type="button" data-view="change"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 11a7.5 7.5 0 0 1 15 0"/><path d="M16.5 9 19.5 12 22.5 9"/><path d="M19.5 13a7.5 7.5 0 0 1-15 0"/><path d="M1.5 15 4.5 12 7.5 15"/></svg><span class="t">契約變更</span></button>
  <button class="nav-i" type="button" data-view="archive"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/></svg><span class="t">結案封存</span></button>
</nav>

<main class="wrap" id="main">
  <section class="sync-card" id="view-sync" aria-labelledby="h-sync" hidden>
    <div class="sync-hd" id="sync-toggle" role="button" tabindex="0" aria-expanded="false" aria-controls="sync-body">
      <span class="chev"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1l5 4-5 4z"/></svg></span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13.5 6.5 5h11l2.5 8.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 13.5h4.5l1.2 2.2h4.6l1.2-2.2H20"/><path d="m9.5 9.2 1.8 1.8 3.4-3.4"/></svg>
      <h2 id="h-sync">進度對帳</h2><span class="sub-t" id="sync-sub">正在讀取工作橋接表…</span>
      <button class="link" type="button" id="sync-refresh">重新讀取</button>
    </div>
    <div class="sync-body" id="sync-body" hidden>
      <div class="sync-list" id="sync-list"><div class="state">正在讀取工作橋接表「履約紀錄專用」…</div></div>
    </div>
  </section>

  <section id="view-att" class="att-box" aria-labelledby="h-att" hidden></section>

  <section id="view-cases" aria-labelledby="h-cases">
    <div class="sec-top">
      <div><button class="link back" type="button" id="back-home" hidden>← 回首頁</button><h2 id="h-cases">履約中案件</h2></div>
      <span class="ctl"><button class="link" type="button" id="dl-zip" hidden>建立案件資料夾</button><button class="link" type="button" id="refresh">重新整理</button><button class="link" type="button" id="expand-all">全部展開</button><button class="link" type="button" id="collapse-all">全部收合</button></span>
    </div>
    <div class="tbl">
      <div class="tbl-in">
        <div class="thead cols" aria-hidden="true"><span>案件／階段／小項</span><span>廠商</span><span>金額</span><span>進度</span><span>狀態</span></div>
        <div id="rows"><div class="state">正在從 試算表 讀取委外案件與契約基準…</div></div>
      </div>
    </div>
  </section>

  <section id="view-parse" aria-labelledby="h-parse" hidden>
    <div class="pp-h"><div class="eyebrow">功能</div><h2 id="h-parse">新案解析</h2></div>
    <form class="pp" id="parse-form" novalidate>
      <section class="stp" id="ps1">
        <div class="node"><i></i></div>
        <div class="card">
          <div class="card-h"><span class="k">STEP 1</span><h3>設定案件</h3></div>
          <div class="card-b">
            <div class="grid3">
              <label class="field"><span>案件簡稱</span><input type="text" id="new-name" list="case-list" placeholder="範例案116" autocomplete="off"></label>
              <label class="field"><span>廠商簡稱</span><input type="text" id="new-vendor" placeholder="廠商名稱" autocomplete="off"></label>
              <label class="field"><span>決標日</span><input type="date" id="award-date"></label>
            </div>
            <datalist id="case-list"></datalist>
            <label class="check"><input type="checkbox" id="mark-past"><span>已過期的項目自動勾選已完成</span></label>
          </div>
        </div>
      </section>

      <section class="stp" id="ps2">
        <div class="node"><i></i></div>
        <div class="card">
          <div class="card-h"><span class="k">STEP 2</span><h3>上傳文件</h3></div>
          <div class="card-b">
            <label class="drop" id="pf-drop" for="pf-input">
              <span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg></span>
              <span><b>拖曳文件到這裡</b><small>契約、需求說明書、經費分析表、議定項目、決標公告，可一次全部放入（PDF、Word、Excel）</small></span>
              <span class="pick">選擇檔案</span>
              <input type="file" id="pf-input" multiple accept=".pdf,.doc,.docx,.xlsx,.xls">
            </label>
            <ul class="pf-files" id="pf-files"></ul>
            <div class="pf-need" id="pf-need" hidden></div>
            <div class="btns"><button class="btn" type="submit" id="parse-go" disabled>開始解析</button><button class="btn ghost" type="button" id="parse-stop" hidden>停止</button></div>
            <p class="hint-err" id="parse-hint" hidden></p>
            <div class="px" id="pf-px" hidden>
              <div class="px-track">
                <canvas class="px-sprite hop" id="pf-sprite" width="16" height="18" aria-hidden="true"></canvas>
                <div class="px-bar" id="pf-bar" role="progressbar" aria-label="解析進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div>
              </div>
              <div class="px-row"><span class="px-pct" id="pf-pct">0%</span><span class="px-msg" id="pf-msg"></span></div>
            </div>
          </div>
        </div>
      </section>

      <section class="stp" id="ps3" hidden>
        <div class="node"><i></i></div>
        <div class="card">
          <div class="card-h"><span class="k">STEP 3</span><h3>履約項目確認</h3></div>
          <div class="card-b">
            <div class="rv-stats" id="rv-stats"></div>
            <details class="rv-meta"><summary>案件基本資料</summary>
              <div class="grid3">
                <label class="field"><span>案件全名</span><input type="text" id="b-full"></label>
                <label class="field"><span>契約編號</span><input type="text" id="b-no"></label>
                <label class="field"><span>契約總價</span><input type="number" id="b-total"></label>
                <label class="field"><span>履約期間起</span><input type="date" id="b-start"></label>
                <label class="field"><span>履約期間迄</span><input type="date" id="b-end"></label>
                <label class="field"><span>決標日</span><input type="date" id="b-award"></label>
                <label class="field"><span>契約生效日</span><input type="date" id="b-eff"></label>
                <label class="field"><span>起算點</span><select id="b-kind"><option value="">（未設定）</option><option>決標日</option><option>契約生效日</option><option>指定日期</option></select></label>
                <label class="field" id="b-fix-f" hidden><span>指定起算日</span><input type="date" id="b-fix"></label>
                <label class="field" style="grid-column:1/-1"><span>契約寫法</span><input type="text" id="b-rule" placeholder="自決標次日起至115年9月30日止"></label>
              </div>
            </details>
            <div class="rv-war" id="rv-war"></div>
            <div class="rv-tbl"><div class="rv-in">
              <div class="rv-thd" aria-hidden="true"><span>項目</span><span>類型</span><span>日期</span><span style="text-align:right">金額</span><span></span></div>
              <div id="rv-items" style="display:grid;gap:10px"></div>
            </div></div>
            <details class="rv-notes" id="rv-notes" hidden><summary id="rv-notes-h"></summary><ul id="notes-list"></ul></details>
            <div class="btns"><button class="btn" type="button" id="cfm-ok">確認</button></div>
          </div>
        </div>
      </section>

      <section class="stp" id="ps4" hidden>
        <div class="node"><i></i></div>
        <div class="card">
          <div class="card-h"><span class="k">STEP 4</span><h3>完成</h3></div>
          <div class="card-b">
            <div class="pf-fin">
              <div style="display:grid;gap:12px;align-content:start">
                <ul class="log" id="parse-log"></ul>
                <div id="pf-done" hidden style="display:grid;gap:12px">
                  <div class="done-card"><canvas id="pf-sprite2" width="16" height="18" aria-hidden="true"></canvas><span id="pf-done-t"></span></div>
                  <div class="btns"><button class="btn" type="button" id="pf-zip">建立案件資料夾</button><button class="btn ghost" type="button" id="pf-see">打開案件</button><button class="btn ghost" type="button" id="pf-next">解析下一個案件</button></div>
                </div>
              </div>
              <pre class="tree" id="pf-tree"></pre>
            </div>
          </div>
        </div>
      </section>
    </form>
  </section>

  <section id="view-notify" aria-labelledby="h-notify" hidden>
    <div class="pp-h"><div class="eyebrow">功能</div><h2 id="h-notify">設定期程通知</h2><p class="sub-t nt-lead">契約基準的項目快到期時，要用哪些方式提醒你。四種方式各自勾選，各自決定通知哪些案件、哪些類型，以及每種類型提前幾天。</p></div>
    <div class="pp" id="nt-list"><div class="state">正在讀取通知設定…</div></div>
    <div class="nt-foot" id="nt-foot" hidden><button class="btn" type="button" id="nt-save" disabled>儲存設定</button><span class="sub-t" id="nt-stat" role="status"></span><span class="sub-t" id="nt-sync"></span></div>
    <p class="foot-note" style="max-width:1080px">日期以契約基準的期限為準，沒有期限的用推算日期。勾「全部案件」時，之後新增的案件也會通知。設定存在 試算表「期程通知設定」頁。網頁每次開啟、儲存設定時，會把要通知的項目抄到 Google 試算表「工作橋接表」的「期程通知」分頁；Email 與行事曆由你自己 Google 帳號裡的 Apps Script（期程通知.gs）每個平日早上 7 點左右發送，信寄到你填的信箱、行程登記在你填的日曆（留空就用安裝程式的帳號與它的預設日曆），同一項目同一方式只通知一次。到期日已過 7 天以上的不補發。你直接在 試算表 改了資料、還沒打開網頁時，試算表會慢一步。試算表 工作卡片與 LINE 推播尚未接上。</p>
  </section>

  <section id="view-archive" aria-labelledby="h-archive" hidden>
    <div class="pp-h"><div class="eyebrow">功能</div><h2 id="h-archive">結案封存</h2><p class="sub-t nt-lead">案件辦完後，先下載「結案總表」放進案件資料夾，再清除履約助手在 試算表 與試算表裡這個案件的資料。案件資料夾裡的檔案一律不動。</p></div>
    <div class="pp" id="ar-body"><div class="state">正在讀取案件…</div></div>
    <div id="ar-cmds" style="max-width:1080px;margin-top:18px"></div>
    <p class="foot-note" style="max-width:1080px">清除範圍：試算表「委外案件」這一列、「契約基準」與「契約外事項」這個案件的所有列（搬到試算表的「垃圾桶」分頁），以及「期程通知設定」裡勾選的這個案件；試算表「履約紀錄專用」「通知紀錄」裡這個案件的列，和公務端的送件紀錄、資料夾登記、判讀結果，由公務帳號的 Apps Script 在 10 分鐘內清除，清除後就不再監看這個案件的資料夾（試算表的列刪了不能還原）。「結案封存」分頁只留一列申請當紀錄，下面「封存紀錄」讀的就是它。「期程通知」分頁會在網頁下次同步時自動拿掉這個案件。試算表「工作清單」的卡片不動。</p>
  </section>

  <section id="view-change" aria-labelledby="h-change" hidden>
    <div class="pp-h"><div class="eyebrow">功能</div><h2 id="h-change">契約變更</h2><p class="sub-t nt-lead">擬契約變更的簽、契約變更條款與契約變更對照表；契約變更生效後，依對照表更新契約基準。</p></div>
    <div class="pp" id="cg-body"><div class="state">正在讀取案件…</div></div>
    <p class="foot-note" style="max-width:1080px">核定層級由網頁依「採購契約變更或加減價核准監辦備查規定一覽表」與本機關「機關採購分層負責表」第十階段計算；擬稿依公文範例裡的契約變更範例（採購單位優先）與承辦人交代。契約變更條款第五條固定寫「自雙方合意之日起生效」。每次契約變更在 試算表「契約外事項」記一件（類型「契約變更」），頁面內存條款與對照表；生效後更新契約基準時，每列備註會記下原值與新值，不再適用的列標為「已變更」而不刪除。</p>
  </section>

</main>
</div>

<div class="toast" id="toast" hidden></div>
<dialog class="done-dlg" id="gw-dlg" aria-labelledby="gw-title">
  <button class="dd-x" type="button" id="gw-close" aria-label="關閉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  <form class="dd-b" id="gw-form" style="display:grid;gap:12px" autocomplete="off">
    <h3 id="gw-title">國網連線</h3>
    <label class="field"><span>金鑰</span><input type="password" id="gw-key" autocomplete="new-password" spellcheck="false"></label>
    <div class="btns"><button class="btn ghost" type="button" id="gw-test">連線測試</button></div>
    <label class="field"><span>模型</span><select id="gw-model" disabled></select></label>
    <label class="check"><input type="checkbox" id="gw-keep" checked><span>記住這台電腦</span></label>
    <p class="s-done" id="gw-ok" hidden></p>
    <p class="hint-err" id="gw-err" hidden></p>
    <div class="btns"><button class="btn" type="submit" id="gw-go" disabled>開始使用</button><button class="btn ghost" type="button" id="gw-forget" hidden>忘記這台電腦</button></div>
  </form>
</dialog>
<script>/*__GW_CFG__*/</script>

<dialog class="done-dlg" id="done-dlg" aria-labelledby="dd-title">
  <button class="dd-x" type="button" id="dd-close" aria-label="關閉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  <form class="dd-b" id="done-form">
    <h3 id="dd-title"></h3>
    <div class="dd-opts" id="dd-pick" hidden></div>
    <div class="acc" id="dd-eng" hidden></div>
    <div id="dd-time" style="display:grid;gap:12px">
      <label class="field"><span id="dd-date-lab">完成日期</span><input type="date" id="dd-date"></label>
      <div id="dd-rv" hidden style="display:grid;gap:12px">
        <label class="field"><span>審查結果</span><select id="dd-res"><option value="pass">通過</option><option value="fix">要修正</option></select></label>
        <label class="field" id="dd-due-f" hidden><span>修正成果期限</span><input type="date" id="dd-due"></label>
      </div>
      <p class="hint-err" id="dd-err" hidden></p>
      <div class="btns" style="align-items:center"><button class="btn" type="submit" id="dd-ok">確定</button><button class="link" type="button" id="dd-back" hidden>← 回到選項</button></div>
    </div>
  </form>
</dialog>

<dialog class="done-dlg" id="cs-dlg" aria-labelledby="cs-title">
  <button class="dd-x" type="button" id="cs-close" aria-label="關閉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  <form class="dd-b" id="cs-form">
    <h3 id="cs-title"></h3>
    <div id="cs-body" class="cs-body"></div>
    <p class="hint-err" id="cs-err" hidden></p>
    <div class="btns"><button class="btn" type="submit" id="cs-ok">儲存</button><button class="btn ghost" type="button" id="cs-reset">用預設</button></div>
  </form>
</dialog>
<dialog class="done-dlg" id="start-dlg" aria-labelledby="sd-title">
  <button class="dd-x" type="button" id="sd-close" aria-label="關閉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  <form class="dd-b" id="start-form" style="display:grid;gap:12px">
    <h3 id="sd-title">起算點</h3>
    <label class="field"><span>起算點</span><select id="sd-kind"><option value="">（未設定）</option><option>決標日</option><option>契約生效日</option><option>指定日期</option></select></label>
    <label class="field"><span>決標日</span><input type="date" id="sd-award"></label>
    <label class="field"><span>契約生效日</span><input type="date" id="sd-eff"></label>
    <label class="field" id="sd-fix-f" hidden><span>指定起算日</span><input type="date" id="sd-fix"></label>
    <label class="field"><span>契約寫法</span><input type="text" id="sd-rule" placeholder="自決標次日起至115年9月30日止"></label>
    <p class="hint-err" id="sd-err" hidden></p>
    <div class="btns"><button class="btn" type="submit" id="sd-ok">儲存</button></div>
  </form>
</dialog>

<script>
(() => {












const NOTION="試算表", SHEETS="Google Sheets";

const VIEW_CASE="gw:委外案件", DS_CASE_ID="gw:委外案件";
const VIEW_BASE="gw:契約基準", DS_BASE_ID="gw:契約基準";
const VIEW_EVT="gw:契約外事項", DS_EVT_ID="gw:契約外事項";

const SHEET_ID="請填入試算表ID（國網版不必填）", TAB="履約紀錄專用";

const LIB={
  mammoth:"https:\\/\\/cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js",
  xlsx:"https:\\/\\/cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
  pdf:"https:\\/\\/cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  pdfw:"https:\\/\\/cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"
};


const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const opt=(v,t,sel)=>\`<option value="\${esc(v)}"\${sel?" selected":""}>\${esc(t)}</option>\`;

const stepCard=(i,title,body,done,on,end)=>\`<section class="stp\${done?" done":""}\${on?" on":""}\${end?" end":""}"><div class="node"><i></i></div><div class="card"><div class="card-h"><span class="k">STEP \${i}</span><h3>\${title}</h3></div><div class="card-b">\${body}</div></div></section>\`;
function toast(m){const t=$("toast");t.textContent=m;t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(()=>t.hidden=true,3200)}
const str=v=>v==null?"":String(v).trim();
const pad2=n=>String(n).padStart(2,"0");
const noParen=s=>s.replace(/（[^）]*）|\\([^)]*\\)/g,"").trim();

const numOk=v=>{const n=typeof v==="number"?v:Number(String(v??"").replace(/[^\\d.]/g,""));return v==null||v===""||!isFinite(n)||n===0?null:n};

const CN={一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
const num=s=>{if(/^\\d+$/.test(s))return +s;if(s==="十")return 10;if(s.length===1)return CN[s];if(s[0]==="十")return 10+CN[s[1]];return CN[s[0]]*10+(CN[s[2]]||0)};

const rel=v=>{if(!v)return[];if(Array.isArray(v))return v;try{const a=JSON.parse(v);return Array.isArray(a)?a:[]}catch(e){return[]}};
const pid=u=>(String(u||"").replace(/-/g,"").match(/[0-9a-f]{32}/i)||[""])[0].toLowerCase();

const colL=j=>{let s="";j++;while(j>0){const r=(j-1)%26;s=String.fromCharCode(65+r)+s;j=Math.floor((j-1)/26)}return s};
const appendMemo=(memo,note)=>memo?\`\${memo}；\${note}\`:note;


const WD=["日","一","二","三","四","五","六"];
const tp=d=>{const o={};new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(d).forEach(x=>o[x.type]=x.value);return o};
const T=tp(new Date()), TODAY=\`\${T.year}-\${T.month}-\${T.day}\`;
const nowStr=()=>{const o=tp(new Date());return \`\${o.year}-\${o.month}-\${o.day} \${o.hour}:\${o.minute}\`};
$("today-label").textContent=\`中華民國 \${+T.year-1911} 年 \${+T.month} 月 \${+T.day} 日（\${WD[new Date(TODAY+"T00:00:00Z").getUTCDay()]}）\`;
const day=v=>v?String(v).slice(0,10):"";
const isoOk=v=>typeof v==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(v)?v:null;
const isoOf=(y,m,d)=>y>1900&&m>=1&&m<=12&&d>=1&&d<=31?\`\${y}-\${pad2(m)}-\${pad2(d)}\`:"";

function toIso(s){
  s=String(s||"").trim();if(!s)return "";
  let m=s.match(/^(\\d{4})[-\\x2F.](\\d{1,2})[-\\x2F.](\\d{1,2})/);if(m)return isoOf(+m[1],+m[2],+m[3]);
  m=s.match(/^(\\d{2,3})(\\d{2})(\\d{2})(?!\\d)/);if(m)return isoOf(+m[1]+1911,+m[2],+m[3]);
  m=s.match(/(\\d{2,3})\\s*[年\\x2F.]\\s*(\\d{1,2})\\s*[月\\x2F.]\\s*(\\d{1,2})/);if(m)return isoOf(+m[1]+1911,+m[2],+m[3]);
  return "";
}

const roc=iso=>\`\${+iso.slice(0,4)-1911}/\${iso.slice(5,7)}/\${iso.slice(8,10)}\`;
const rocS=iso=>\`\${+iso.slice(0,4)-1911}/\${+iso.slice(5,7)}/\${+iso.slice(8,10)}\`;
const rocY=iso=>iso?\`\${+iso.slice(0,4)-1911}年\${+iso.slice(5,7)}月\${+iso.slice(8,10)}日\`:"○○年○○月○○日";
const rocW=iso=>\`\${+iso.slice(0,4)-1911}年\${+iso.slice(5,7)}月\${+iso.slice(8,10)}日（\${WD[new Date(iso+"T00:00:00Z").getUTCDay()]}）\`;

const isoUTC=(y,m0,d)=>new Date(Date.UTC(y,m0,d)).toISOString().slice(0,10);
const ymd=iso=>iso.split("-").map(Number);
const addMonths=(iso,n)=>{const [y,m,d]=ymd(iso);const last=new Date(Date.UTC(y,m-1+n+1,0)).getUTCDate();return isoUTC(y,m-1+n,Math.min(d,last))};
const addDays=(iso,n)=>new Date(Date.parse(iso+"T00:00:00Z")+n*864e5).toISOString().slice(0,10);
const monthEnd=(iso,n)=>{const [y,m]=ymd(iso);return isoUTC(y,m+n,0)};

function defaultDue(){let d=addDays(TODAY,14);const w=new Date(d+"T00:00:00Z").getUTCDay();if(w===6)d=addDays(d,2);else if(w===0)d=addDays(d,1);return d}


const money=n=>n==null||n===""?"":"NT$ "+Number(n).toLocaleString("en-US");
const twd=n=>{n=Math.round(Math.abs(Number(n)||0));const w=Math.floor(n/10000),r=n%10000;return "新臺幣"+(w?\`\${w.toLocaleString("en-US")}萬\`:"")+(r||!w?r.toLocaleString("en-US"):"")+"元整"};

const MONEY_RULE=\`==== 金額寫法（承辦人規定，優先於例稿） ====
文字敘述中提到金額，一律寫成「新臺幣123萬4,500元整」：前面加「新臺幣」，萬以上用「萬」，萬以下每三位加逗號，最後寫「元整」（例：新臺幣1,500萬元整、新臺幣9萬8,000元整）。只有表格裡純數字表達的欄位例外，照表格原本格式填數字。例稿裡其他寫法（NT$、阿拉伯數字不加萬、少了「整」）都要改成這種寫法。\`;



let mcp=null, sample=null, downloads=null;

let CASES=[], casesReady=false, notionErr="";
const caseOf=url=>CASES.find(c=>c.url===url);


function errText(e){
  if(e&&e.code==="tool_error")return String(e.message||"讀寫試算表失敗").slice(0,300);
  return "連不到公務帳號的 Apps Script（"+((e&&e.code)||(e&&e.message)||"未知錯誤")+"），稍後再按「重新整理」。";
}
function sheetErrText(e){
  if(e&&e.code==="bad_sheet")return "讀不到「履約紀錄專用」分頁的欄名（第一列要有「檔案ID」等欄位）。請確認分頁名稱和欄名沒有被改掉。";
  return errText(e).replace("重新整理","重新讀取");
}
function sampleErrBase(e){
  return ({cancelled:"已停止。",not_granted:"你沒有允許這個頁面使用 國網 AI，所以無法解析。",sampling_disabled:"這個帳號目前不能使用 國網 AI。",rate_limited:"國網 AI 用量已達上限，請稍後再試。",
    prompt_too_large:"文件太大，請只放契約主文、需求說明書與經費分析表。",invalid_json:"國網 AI 的回覆格式不對，請再按一次「開始解析」。",refused:"國網 AI 無法處理這份文件。",
    session_expired:"公務帳號的登入已過期，請重新登入 Google 後重新整理頁面。",tools_unavailable:"這個檢視無法解析，請重新整理頁面。"})[e&&e.code]||"解析中斷（"+((e&&e.code)||"未知錯誤")+"），請稍後再試。";
}



const rawPayload=r=>r&&r.payload!==undefined?r.payload:r;
const payloadOf=r=>{let p=rawPayload(r);if(typeof p==="string"){try{p=JSON.parse(p)}catch(e){}}return p};

function payloadText(p){
  if(p==null)return "";
  if(typeof p==="string"){const t=p.trim();if(t.startsWith("{")||t.startsWith("[")){try{return payloadText(JSON.parse(t))}catch(e){}}return p}
  if(Array.isArray(p))return p.map(payloadText).join("\\n");
  if(typeof p==="object"){for(const k of ["text","content","markdown","result"])if(p[k])return payloadText(p[k]);return Object.values(p).map(payloadText).join("\\n")}
  return String(p);
}



async function queryView(view,fresh){
  const all=[];let cursor=null,more=false;
  for(let i=0;i<20;i++){
    const data={mode:"view",view_url:view,page_size:100};
    if(cursor)data.start_cursor=cursor;
    const p=payloadOf(await mcp.callTool(NOTION,"notion-query-data-sources",{data},fresh?{cache:{refresh:true}}:undefined))||{};
    all.push(...(p.results||[]));
    more=!!p.has_more;cursor=p.next_cursor;
    if(!more||!cursor)break;
  }
  return {results:all,has_more:more};
}
const notionUpdate=(page,properties)=>mcp.callTool(NOTION,"notion-update-page",{page_id:page,command:"update_properties",properties});
const notionReplace=(page,text)=>mcp.callTool(NOTION,"notion-update-page",{page_id:page,command:"replace_content",new_str:text});
const notionCreatePages=(ds,pages)=>mcp.callTool(NOTION,"notion-create-pages",{parent:{type:"data_source_id",data_source_id:ds},pages});
const notionCreate=(ds,properties,content)=>notionCreatePages(ds,[content===undefined?{properties}:{properties,content}]);

const notionText=async id=>payloadText(rawPayload(await mcp.callTool(NOTION,"notion-fetch",{id},{cache:false})));

const notionUrlIn=r=>{const p=rawPayload(r)||{};return (p.pages&&p.pages[0]&&p.pages[0].url)||""};

const dateProp=(name,iso)=>({[\`date:\${name}:start\`]:iso,[\`date:\${name}:is_datetime\`]:0});



async function sheetValues(range){const p=payloadOf(await mcp.callTool(SHEETS,"get_values",{spreadsheetId:SHEET_ID,range},{cache:false}));return (p&&p.values)||[]}
const sheetWrite=(range,values)=>mcp.callTool(SHEETS,"update_values",{spreadsheetId:SHEET_ID,range,values});
const sheetHead=values=>(values[0]||[]).map(s=>String(s??"").trim());

function sheetObjects(values,cols){
  const head=sheetHead(values);
  return {head,len:values.length,rows:values.slice(1).map((row,i)=>{const o={_row:i+2,_i:i};for(const k in cols){const j=head.indexOf(cols[k]);o[k]=j<0?"":String(row[j]??"").trim()}return o})};
}

async function readTab(tab,range){
  const v=await sheetValues(\`\${tab}!\${range}\`),head=sheetHead(v);
  return {head,len:v.length,rows:v.slice(1).map((r,i)=>{const o={_row:i+2};head.forEach((h,j)=>{if(h)o[h]=String(r[j]??"").trim()});return o})};
}
async function tabRead(tab,range){try{return await readTab(tab,range)}catch(e){if(/Unable to parse range|not found|找不到/i.test(String(e&&e.message||"")))return null;throw e}}

async function sheetPut(tab,rows,width,oldLen){
  const vals=rows.map(r=>{const x=r.map(v=>v==null?"":String(v));while(x.length<width)x.push("");return x});
  while(vals.length<oldLen)vals.push(Array(width).fill(""));
  const step=width>=8?50:200;
  for(let i=0;i<vals.length;i+=step){const part=vals.slice(i,i+step);await sheetWrite(\`\${tab}!A\${i+1}:\${colL(width-1)}\${i+part.length}\`,part)}
}









const PERIOD=/第\\s*(\\d+|[一二三四五六七八九十]+)\\s*期/;


const CHAIN_RE=/^(.*?)\\s*｜\\s*(審查|(\\d+)\\s*次成果繳交|(\\d+)\\s*次審查)\\s*$/;
const isChain=it=>CHAIN_RE.test(String(it&&it.name||""));
function chainInfo(it){const m=String(it&&it.name||"").match(CHAIN_RE);if(!m)return null;return {base:m[1].trim(),kind:m[2]==="審查"||m[4]?"review":"deliv",n:m[2]==="審查"?1:+(m[3]||m[4])}}
const delivBase=it=>String(it.name||"").replace(/\\s*[（(]\\s*(\\d{3}\\s*[\\x2F.]\\s*\\d{1,2}\\s*[\\x2F.]\\s*\\d{1,2}|\\d{3}\\s*年[^）)]*)\\s*[）)]\\s*$/,"").trim();

const PAYNOTE_RE=/｜\\s*通知(完成)?付款\\s*$/;
const isPayNote=it=>PAYNOTE_RE.test(String(it&&it.name||""));
const PAY_LAB=["","公文簽辦","通知完成付款"];
const stepLabel=(kind,n)=>kind==="pay"?PAY_LAB[n]||"":kind==="review"?(n===1?"審查":\`\${n}次審查\`):(n===1?"成果繳交":\`\${n}次成果繳交\`);
const stepRowName=(d,kind,n)=>\`\${delivBase(d)}｜\${kind==="review"?(n===1?"審查":\`\${n}次審查\`):\`\${n}次成果繳交\`}\`;


const sub=it=>isChain(it)||isPayNote(it)?7:/二次審查/.test(it.name)?4:/二次繳交/.test(it.name)?3:/查驗付款|驗收付款/.test(it.name)||it.type==="付款期"?5:/審查/.test(it.name)&&it.type!=="交付項目"?2:it.type==="交付項目"?1:6;

const isWarranty=n=>!/^\\s*第\\s*(\\d+|[一二三四五六七八九十]+)\\s*期/.test(n)&&/保固/.test(n);

const isRefund=n=>/^\\s*保固\\s*[：:]\\s*[發退返]還保固保證金/.test(String(n||""));

const isDropped=it=>it.type==="里程碑"&&!isAccept(it)&&!/^\\s*第/.test(it.name)&&(/^\\s*(決標|契約生效|簽約|訂約)/.test(it.name)||/履約(期限|期間)屆滿/.test(it.name)||/^\\s*全案驗收/.test(it.name));
function stageKey(it){
  if(isWarranty(it.name))return "保固服務";

  if(/^\\s*全案驗收合格/.test(it.name))return "保固服務";

  if(/履約保證金/.test(it.name)&&!/^\\s*第/.test(it.name))return "履約保證金";

  if(!/^\\s*第/.test(it.name)){const s=it.name.match(/^(.+?)\\s*第\\s*\\d+\\s*次/);if(s)return s[1].trim()}
  if(/工作會議/.test(it.name))return "專案工作會議";
  if(it.type==="付款期"){
    const m=it.pay.match(/第\\s*([\\d一二三四五六七八九十、，,及與和至\\-~～]+?)\\s*期/);
    if(m){const ns=(m[1].match(/\\d+|[一二三四五六七八九十]+/g)||[]).map(num).filter(Boolean);if(ns.length)return "第"+Math.max(...ns)+"期"}
    const n=it.name.match(PERIOD);return n?"第"+num(n[1])+"期":"付款";
  }
  const m=it.name.match(/^\\s*第\\s*(\\d+|[一二三四五六七八九十]+)\\s*期/);
  if(m)return "第"+num(m[1])+"期";
  if(it.type==="交付項目")return it.date?"?":"交付項目";
  if(it.type==="工作項目")return it.date?"工作項目":"持續性工作";
  return "其他";
}

const ACC_STEPS=["簽主驗","辦驗收","驗收紀錄"], PAY_STEPS=["繳納保固金","簽付款","通知付款"];
const stepOf=it=>{const m=String(it.name||"").match(/^\\s*第\\s*(?:\\d+|[一二三四五六七八九十]+)\\s*期\\s*[：:]\\s*(簽主驗|辦驗收|驗收紀錄|繳納保固金|簽付款|請款核銷|通知付款)\\s*$/);return m?(m[1]==="請款核銷"?"通知付款":m[1]):""};

const isAccept=it=>/^\\s*全案驗收合格/.test(it.name)||stepOf(it)==="辦驗收";
const ORDER=["交付項目","工作項目","專案工作會議","持續性工作","付款","其他","保固服務"];

const STEP_NAME={2:"審查",3:"修正成果",4:"二次審查"};
const stepVisible=x=>x.st!=="chg"&&(sub(x)===2||x.st==="done"||x.st==="run"||!!x.date);

function placeDate(it){
  if(it.date)return it.date;
  let m=it.name.match(/（\\s*(\\d{3})\\s*年\\s*第\\s*(\\d)\\s*季\\s*）/);
  if(m){const y=+m[1]+1911,mm=+m[2]*3;return \`\${y}-\${String(mm).padStart(2,"0")}-\${mm===3||mm===12?31:30}\`}
  m=it.name.match(/（\\s*(\\d{3})\\s*年\\s*(\\d{1,2})\\s*月\\s*）/);
  if(m)return \`\${+m[1]+1911}-\${String(+m[2]).padStart(2,"0")}-15\`;
  return "";
}

function chainOf(its,d){const b=delivBase(d);return its.filter(x=>{const ci=chainInfo(x);return ci&&ci.base===b&&x.st!=="chg"}).map(x=>({x,ci:chainInfo(x)})).sort((a,b)=>a.ci.n-b.ci.n||(a.ci.kind==="deliv"?-1:1)).map(o=>o.x)}
function delivUnit(its,d){
  const ch=chainOf(its,d);
  if(!d.actual&&!ch.length)return d;
  const first={...d,_lab:"成果繳交",_step:"deliv1",_parent:d.url,st:d.actual?"done":"todo",date:d.date};
  return {...d,review:[first,...ch.map(x=>({...x,_lab:stepLabel(chainInfo(x).kind,chainInfo(x).n),_step:"chain",_parent:d.url}))]};
}
const isPayRow=x=>!!x&&!x.other&&!stepOf(x)&&!isChain(x)&&!isPayNote(x)&&sub(x)===5&&!/驗收付款/.test(x.name||"");
function payUnit(its,x){
  if(x.st==="chg")return x;
  const nt=its.find(y=>isPayNote(y)&&y.st!=="chg");
  const s1={...x,_lab:PAY_LAB[1],_step:"pay1",_parent:x.url,st:x.st==="done"?"done":x.st==="run"?"run":"todo"};
  const s2=nt?{...nt,_lab:PAY_LAB[2],_step:"pay2",_parent:x.url}:{url:x.url,name:x.name,type:"工作項目",_lab:PAY_LAB[2],_step:"pay2",_parent:x.url,st:"todo",date:"",actual:"",kind:"",rule:"",calc:"",memo:""};
  const st=s1.st==="done"&&s2.st==="done"?"done":s1.st!=="todo"||s2.st!=="todo"?"run":"todo";
  return {...x,st,review:[s1,s2]};
}
function unitsOf(k,its){
  if(!/^第\\d+期$/.test(k))return its;
  const plain=its.filter(x=>x.other||(!stepOf(x)&&!isChain(x)&&!isPayNote(x)));
  const rs=plain.filter(x=>!x.other&&[2,3,4].includes(sub(x)));

  const before=plain.filter(x=>x.other||sub(x)===1).map(x=>x.other?x:delivUnit(its,x)),after=plain.filter(x=>!x.other&&![1,2,3,4].includes(sub(x))).map(x=>isPayRow(x)?payUnit(its,x):x);
  let review=[];

  if(rs.length&&rs.some(x=>x.st!=="chg")){
    const vis=rs.filter(stepVisible),last=vis[vis.length-1];
    review=[last?{...last,other:false,name:k+"：審查",type:"工作項目",amt:null,review:vis}:{name:k+"：審查",type:"工作項目",st:"chg",date:"",review:[],url:rs[0].url}];
  }

  const grp=(names,title)=>{
    const st=names.map(n=>its.find(x=>!x.other&&stepOf(x)===n)).filter(x=>x&&x.st!=="chg");
    if(!st.length)return [];
    const done=st.every(x=>x.st==="done"),any=st.some(x=>x.st==="done"||x.st==="run");
    const dated=[...st].reverse().find(x=>x.date)||st[st.length-1];
    const amt=st.reduce((s,x)=>s+(x.type==="付款期"&&x.amt?x.amt:0),0)||null;
    return [{...dated,other:false,name:k+"："+title(st),type:st.some(x=>x.type==="付款期")?"付款期":"工作項目",amt,st:done?"done":any?"run":"todo",actual:done?dated.actual:"",review:st}];
  };
  return [...before,...review,...grp(ACC_STEPS,()=>"驗收"),...grp(PAY_STEPS,s=>s.some(x=>stepOf(x)==="繳納保固金")?"付款及繳納保固金":"付款"),...after];
}

function ruleText(it){
  const r=(it.rule||"").split(/[；;]/)[0].trim();
  if(r&&!/^\\d{2,3}\\s*年\\s*\\d{1,2}\\s*月\\s*\\d{1,2}\\s*日/.test(r))return noParen(r);
  if(/^保固/.test(it.calc))return it.date?"":"驗收合格後排定";
  if(it.kind==="推"&&it.calc){
    let c=noParen(it.calc.split(/[；;]/)[0]);const i=c.indexOf("＋");
    if(i>=0&&/交付|繳交|送達|驗收|推算日|成果/.test(c.slice(0,i)))c=c.slice(i+1);
    return c.trim();
  }
  return "";
}

function oneLine(it){
  const m=it.name.match(/\\s*[（(]\\s*(\\d{3}\\s*\\x2F\\s*\\d{1,2}\\s*\\x2F\\s*\\d{1,2}|\\d{3}\\s*年[^）)]*)\\s*[）)]\\s*$/);
  const base=m?it.name.slice(0,m.index):it.name,token=m?m[1].replace(/\\s+/g,""):"";
  let d=dueText(it);
  if(!it.date&&token&&!/實際/.test(d))d=d?\`\${d}，\${token}\`:token;
  return d?\`\${base}（\${d}）\`:base;
}
function dueText(it){
  const r=ruleText(it),a=it.actual?\`實際 \${rocS(it.actual)}\`:"";
  const base=!it.date?r:r?\`\${r}，\${rocS(it.date)}\`:\`\${it.kind==="推"?"推算":"期限"} \${rocS(it.date)}\`;
  return [base,a].filter(Boolean).join("，");
}
function buildCase(c,i){
  const items=(c.rows||[]).map(r=>{
    const due=day(r["date:期限:start"]), est=day(r["date:推算日期:start"]);
    const memo=r["備註"]||"";
    return {name:r["項目"]||"（未命名）",type:r["類型"]||"",st:{"已完成":"done","進行中":"run","已變更":"chg"}[r["狀態"]]||"todo",
      date:due||est,kind:due?"期":est?"推":"",note:[r["依據"],r["期限規則"]||r["推算依據"]].filter(Boolean).join(" · "),
      amt:r["金額"]==null||r["金額"]===""?null:Number(r["金額"]),pay:r["付款條件"]||"",fund:r["經費科目"]||"",url:r.url,
      rule:r["期限規則"]||"",calc:r["推算依據"]||"",memo,
      actual:day(r["date:實際日期:start"])};
  }).filter(it=>!isDropped(it));
  // 有「辦驗收」、沒有「驗收紀錄」的期別，補一個暫時的驗收紀錄格（寫入時才新增 Notion 列）
  items.filter(x=>stepOf(x)==="辦驗收"&&x.st!=="chg").forEach(x=>{
    const p=(x.name.match(/^\\s*第\\s*(\\d+|[一二三四五六七八九十]+)\\s*期/)||[])[1];if(!p)return;
    const nm=\`第\${num(p)}期：驗收紀錄\`;
    if(items.some(y=>stepOf(y)==="驗收紀錄"&&y.st!=="chg"&&(y.name.match(PERIOD)||[])[1]&&num(y.name.match(PERIOD)[1])===num(p)))return;
    items.push({name:nm,type:"工作項目",st:"todo",date:"",kind:"",note:"",amt:null,pay:"",fund:"",url:\`virt:\${x.url}#驗收紀錄\`,rule:"",calc:"",memo:"",actual:"",_virt:true});
  });
  const map=new Map();items.forEach(it=>{const k=stageKey(it);if(!map.has(k))map.set(k,[]);map.get(k).push(it)});
  const numbered=[...map.keys()].filter(k=>/^第\\d+期$/.test(k)).sort((a,b)=>num(a.match(/\\d+/)[0])-num(b.match(/\\d+/)[0]));
  if(map.has("?")){
    const maxd=numbered.map(k=>[k,map.get(k).reduce((m,x)=>x.date>m?x.date:m,"")]);
    map.get("?").forEach(it=>{const hit=maxd.find(([,d])=>d&&d>=it.date);const k=hit?hit[0]:(numbered[numbered.length-1]||"交付項目");if(!map.has(k))map.set(k,[]);map.get(k).push(it)});
    map.delete("?");
  }

  if(numbered.length){
    const lastDeliv=numbered.map(k=>[k,map.get(k).filter(x=>sub(x)===1).reduce((m,x)=>x.date>m?x.date:m,"")]);
    const movable=[...map.keys()].filter(k=>!numbered.includes(k)&&!["交付項目","持續性工作","付款","履約保證金","保固服務","其他"].includes(k));
    movable.forEach(k=>{
      const keep=[];
      map.get(k).forEach(it=>{
        const d=placeDate(it);
        if(!d){keep.push(it);return}
        const hit=lastDeliv.find(([,m])=>m&&m>=d);const target=hit?hit[0]:numbered[numbered.length-1];
        it.other=true;map.get(target).push(it);
      });
      if(keep.length)map.set(k,keep);else map.delete(k);
    });
  }
  const series=[...map.keys()].filter(k=>!numbered.includes(k)&&!ORDER.includes(k)&&k!=="履約保證金");
  const keys=[...(map.has("履約保證金")?["履約保證金"]:[]),...numbered,...series,...ORDER.filter(k=>map.has(k))];
  const byDate=(a,b)=>(isAccept(b)?1:0)-(isAccept(a)?1:0)||(a.date||"9999").localeCompare(b.date||"9999");
  const byPlace=(a,b)=>(placeDate(a)||"9999").localeCompare(placeDate(b)||"9999");
  const stages=keys.map(k=>{const its=map.get(k).sort(/^第\\d+期$/.test(k)?(a,b)=>(b.other?1:0)-(a.other?1:0)||(a.other?byPlace(a,b):sub(a)-sub(b)||byDate(a,b)):byDate);return {name:k,items:its,units:unitsOf(k,its)}}).filter(s=>s.units.some(u=>u.st!=="chg"));

  const inWar=c["履約狀態"]==="保固中"||items.some(x=>isAccept(x)&&x.actual);
  const ws=stages.find(s=>s.name==="保固服務");
  if(ws&&!inWar){
    const ser=new Map(),out=[];
    ws.units.forEach(u=>{
      const m=u.name.match(/^\\s*保固\\s*[：:]\\s*(.+?)\\s*第\\s*\\d+\\s*次/);
      if(!m){out.push(u);return}
      if(u.st==="chg")return;
      if(!ser.has(m[1])){const g={name:"保固："+m[1],type:"工作項目",st:"todo",date:"",kind:"",url:u.url,rule:"",calc:"",memo:"",actual:"",pay:"",note:"",amt:null,n:0};ser.set(m[1],g);out.push(g)}
      ser.get(m[1]).n++;
    });
    ser.forEach(g=>g.name+=\`（共 \${g.n} 次，進入保固期後展開）\`);
    ws.units=out;
  }

  if(!ws&&items.some(x=>/保固/.test(x.name)&&x.st!=="chg"))stages.push({name:"保固服務",items:[],units:[],empty:true});
  const open_=x=>x.st!=="done"&&x.st!=="chg";
  let status;
  if(!items.length)status=["待解析","p-new"];
  else if(c["履約狀態"]==="保固中"||items.some(x=>isAccept(x)&&x.actual))status=["保固中","p-done"];
  else if(c["履約狀態"]==="驗收中")status=["全案驗收中","p-acc"];
  else{
    const per=stages.filter(s=>/^第\\d+期$/.test(s.name));
    const a=per.find(s=>s.items.some(x=>sub(x)===1&&open_(x)));
    const b=per.find(s=>s.items.some(open_));
    status=a?[a.name+"履約中","p-run"]:b?[b.name+"查驗中","p-acc"]:["待驗收","p-acc"];
  }
  return {url:c.url,name:c["案件"]||"（未命名案件）",full:c["案件全名"]||"",vendor:c["廠商"]||"",no:c["契約編號"]||"",amount:c["契約總價"],
    period:c["date:履約期間:start"]?\`\${roc(day(c["date:履約期間:start"]))}–\${c["date:履約期間:end"]?roc(day(c["date:履約期間:end"])):""}\`:"",
    color:/^#[0-9a-f]{6}$/i.test(String(c["代表色"]||"").trim())?String(c["代表色"]).trim():\`var(--c\${(i%6)+1})\`,items,stages,status,more:c.more,raw:c,start:startOf(c)};
}

function startOf(c){
  const award=day(c["date:決標日:start"]),eff=day(c["date:契約生效日:start"]),fix=day(c["date:指定起算日:start"]),kind=c["起算點"]||"",rule=c["起算規定"]||"";
  const date=kind==="決標日"?award:kind==="契約生效日"?eff:kind==="指定日期"?fix:"";
  return {kind,date,award,eff,fix,rule};
}

function startFacts(c){
  const s=c.start||startOf(c.raw||{}),Y=d=>d?rocY(d):"○○（案件基本資料沒填）";
  return [\`決標日：\${Y(s.award)}\`,\`契約生效日：\${Y(s.eff)}\`,
    s.kind?\`履約期間及期限起算點：\${s.kind}\${s.kind==="指定日期"?\`（\${Y(s.fix)}）\`:""}\${s.rule?\`；契約寫法「\${s.rule}」\`:""}（文中寫履約期間或期限起算時，照這個起算點與契約寫法，不要自行改成決標日或契約生效日；起算點的日期沒填就寫○○）\`
      :"履約期間及期限起算點：案件基本資料沒填（文中要寫起算點或起算日期時寫○○，不要自行假設是決標日或契約生效日）"].join("\\n");
}
const periodic=n=>/^第\\d+期$/.test(n);
function subLabel(it,stageName){
  if(stepOf(it))return stepOf(it);
  if(periodic(stageName)&&!it.other){const s=sub(it);if(s===1)return "成果繳交";if(s===2)return "審查";if(s===3)return "二次繳交";if(s===4)return "二次審查";if(s===5)return /驗收付款/.test(it.name)?"驗收付款":"查驗付款"}
  return it.name.replace(/^\\s*第\\s*\\d+\\s*期\\s*：/,"");
}
const dateLabel=l=>/工作會議/.test(l)?"開會日期":/驗收紀錄/.test(l)?"驗收紀錄核准日":/驗收合格|辦驗收/.test(l)?"驗收合格日":/簽主驗/.test(l)?"奉核日":/簽付款/.test(l)?"付款簽決行日":/通知付款|請款核銷/.test(l)?"付款通知函發文日":/繳交$/.test(l)&&!/保證金/.test(l)?"收文日":/審查$/.test(l)?"奉核日":/付款$/.test(l)?"付款通知日":"實際日期";
const stageOf=(c,name)=>c?c.stages.find(s=>s.name===name):null;
const findItem=(c,url)=>c?c.items.find(i=>i.url===url):null;
function findAny(url){for(const c of CASES){const it=c.items.find(i=>i.url===url);if(it)return {c,it}}return null}
const isDelivRow=(it,stage)=>!!it&&periodic(stage||"")&&!it.other&&!stepOf(it)&&!isChain(it)&&sub(it)===1;

const isPerfBond=it=>!!it&&/(繳交|繳納)履約保證金/.test(it.name);



const EVT_TYPES=["人員異動","資安事件","加開會議","契約變更","其他"];
let EVENTS=[];
function evtOf(r){
  const log=String(r["紀錄"]||"");
  return {url:r.url,name:r["事件"]||"（未命名事件）",type:r["類型"]||"其他",open:r["狀態"]!=="已結案",caseId:pid(rel(r["所屬案件"])[0]),start:day(r["date:起始日:start"]),due:day(r["date:期限:start"]),link:r["關聯階段"]||"",
    folders:String(r["資料夾"]||"").split(/\\n+/).map(x=>x.trim()).filter(Boolean),log,
    recs:log.split(/\\n+/).map(l=>l.trim()).filter(Boolean).map(l=>{const p=l.split("｜");return {date:p[0]||"",label:p[1]||"",file:p.slice(2).join("｜")}}).sort((a,b)=>a.date.localeCompare(b.date))};
}



async function load(fresh){
  $("refresh").disabled=true;$("updated").textContent="更新中…";
  try{
    const [cp,bp,ep]=await Promise.all([queryView(VIEW_CASE,fresh),queryView(VIEW_BASE,fresh),queryView(VIEW_EVT,fresh).catch(()=>({results:[]}))]);
    const list=(cp.results||[]).filter(r=>r["履約狀態"]!=="已結案");
    const byCase=new Map();
    (bp.results||[]).forEach(r=>rel(r["所屬案件"]).forEach(u=>{const k=pid(u);if(!byCase.has(k))byCase.set(k,[]);byCase.get(k).push(r)}));
    list.forEach(c=>{c.rows=byCase.get(pid(c.url))||[];c.more=!!bp.has_more});
    list.sort((a,b)=>(rel(b["契約基準"]).length?1:0)-(rel(a["契約基準"]).length?1:0)||day(b["date:履約期間:start"]).localeCompare(day(a["date:履約期間:start"])));
    EVENTS=(ep.results||[]).map(evtOf);
    CASES=list.map(buildCase);casesReady=true;notionErr="";
    CASES.forEach(c=>{c.events=EVENTS.filter(e=>e.caseId===pid(c.url)).sort((a,b)=>(a.start||"").localeCompare(b.start||""))});
    applyCaseOrder();
    render();fillCaseSelect();
    const o=tp(new Date());$("updated").textContent=\`資料更新：\${o.hour}:\${o.minute}\`;
    warrantySync();ntAfterLoad();
  }catch(e){
    $("rows").innerHTML=\`<div class="state err">\${esc(errText(e))}</div>\`;
    $("updated").textContent="未能讀取 試算表";
    if(!casesReady){notionErr=errText(e);renderSync()}
  }finally{$("refresh").disabled=false}
}



function warrantyPlan(c){
  const acc=c.items.find(x=>isAccept(x)&&x.actual);if(!acc)return [];
  const start=acc.actual,out=[];
  const ex=c.items.find(x=>/^保固起算日＋\\d+個月－1日/.test(x.calc));
  const exp=ex?addDays(addMonths(start,+ex.calc.match(/＋(\\d+)個月/)[1]),-1):"";
  c.items.forEach(it=>{
    if(it.st==="chg")return;
    let field="",val="",m;
    if((m=it.calc.match(/^保固起算日所在月＋(\\d+)個月/))){field="推算日期";val=monthEnd(start,+m[1])}
    else if(/^保固起算日＋\\d+個月－1日/.test(it.calc)){field="期限";val=exp}
    else if((m=it.calc.match(/^保固期滿＋(\\d+)日/))&&exp){field="推算日期";val=addDays(exp,+m[1])}
    if(!field||!val)return;
    const cur=field==="期限"?(it.kind==="期"?it.date:""):(it.kind==="推"?it.date:"");
    if(cur!==val)out.push({it,field,val});

    if(field==="期限"&&val<TODAY&&it.st!=="done")out.push({it,field:"完成",val});
  });
  return out;
}
const WS_TRIED=new Set();
let wsBusy=false;

async function warrantySync(){
  if(!mcp||wsBusy)return;
  const jobs=[],status=[];
  CASES.forEach(c=>{
    warrantyPlan(c).forEach(j=>{const k=j.it.url+"|"+j.field+"|"+j.val;if(!WS_TRIED.has(k)){WS_TRIED.add(k);jobs.push(j)}});
    const st=c.raw["履約狀態"];
    if(c.items.some(x=>isAccept(x)&&x.actual)&&st!=="保固中"&&st!=="已結案"&&!WS_TRIED.has(c.url+"|保固中")){WS_TRIED.add(c.url+"|保固中");status.push(c)}
  });
  if(!jobs.length&&!status.length)return;
  wsBusy=true;let n=0;
  try{
    for(const j of jobs){
      if(j.field==="完成"){await notionUpdate(j.it.url,{...dateProp("實際日期",j.val),"狀態":"已完成","備註":appendMemo(j.it.memo,\`\${+T.month}/\${+T.day} 網頁：保固期滿日 \${rocS(j.val)} 已過，自動標為已完成\`)});n++;continue}
      await notionUpdate(j.it.url,dateProp(j.field,j.val));n++;
    }
    for(const c of status)await notionUpdate(c.url,{"履約狀態":"保固中"});
    toast(\`已依驗收合格日更新保固日期 \${n} 列\${status.length?\`，\${status.map(c=>c.name).join("、")}改為保固中\`:""}\`);
  }catch(e){toast("更新保固日期失敗："+errText(e))}
  finally{wsBusy=false}
  load(true);
}



const CHEV='<span class="chev"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1l5 4-5 4z"/></svg></span>';

const openLate=i=>i.kind==="期"&&i.st!=="done"&&i.st!=="chg"&&!i.actual&&i.date<TODAY;
const doneLate=i=>i.kind==="期"&&i.st!=="chg"&&!!i.actual&&i.actual>i.date;
function stat(items){
  const live=items.filter(i=>i.st!=="chg");
  const done=live.filter(i=>i.st==="done").length, run=live.some(i=>i.st==="run");
  const late=live.some(openLate);
  let pill=!live.length?["已變更","p-todo"]:done===live.length?["已完成","p-done"]:(run||done)?["履約中","p-run"]:["未開始","p-todo"];
  if(late&&pill[0]!=="已完成")pill=["需注意","p-warn"];
  return {done,total:live.length,pct:live.length?Math.round(done/live.length*100):0,pill,amt:items.filter(i=>i.type==="付款期").reduce((s,i)=>s+(i.amt||0),0)};
}
const prog=s=>\`<div class="prog"><span class="t"><i style="width:\${s.pct}%"></i></span><span class="num">\${s.pct}%</span></div>\`;
const pill=p=>\`<span class="pill \${p[1]}">\${esc(p[0])}</span>\`;
function nextNode(c){
  const n=c.items.filter(i=>i.st!=="done"&&i.st!=="chg"&&i.date).sort((a,b)=>a.date.localeCompare(b.date))[0];
  if(!n)return "";
  const note=openLate(n)?\` <span class="flag">· 期限已過</span>\`:"";
  return \`下一節點 <span class="num">\${roc(n.date)}</span> \${esc(n.name)}\${note}\`;
}

const open=new Set();
try{JSON.parse(localStorage.getItem("lvyue-open2")||"[]").forEach(k=>open.add(k))}catch(e){}
const saveOpen=()=>{try{localStorage.setItem("lvyue-open2",JSON.stringify([...open]))}catch(e){}};

let view="home";
try{view=localStorage.getItem("lvyue-view")||"home"}catch(e){}
if(view==="all"||view==="sync")view="home";
const isCaseView=v=>v!=="home"&&v!=="parse"&&v!=="notify"&&v!=="archive"&&v!=="change";
let syncOpen=false;
const mobile=()=>matchMedia("(max-width:900px)").matches;
function setNav(on){
  if(mobile()){document.body.classList.toggle("nav-open",on);document.body.classList.remove("nav-off");$("scrim").hidden=!on}
  else{document.body.classList.toggle("nav-off",!on);document.body.classList.remove("nav-open");$("scrim").hidden=true;try{localStorage.setItem("lvyue-nav",on?"1":"0")}catch(e){}}
  $("menu-btn").setAttribute("aria-expanded",on);
}
const navShown=()=>mobile()?document.body.classList.contains("nav-open"):!document.body.classList.contains("nav-off");
try{if(localStorage.getItem("lvyue-nav")==="0"&&!mobile())setNav(false)}catch(e){}
if(mobile())setNav(false);
$("menu-btn").addEventListener("click",()=>setNav(!navShown()));
$("scrim").addEventListener("click",()=>setNav(false));
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&mobile()&&navShown()){setNav(false);$("menu-btn").focus()}});
function applyView(){
  const isCase=isCaseView(view);
  $("view-cases").hidden=view==="parse"||view==="notify"||view==="archive"||view==="change";$("view-change").hidden=view!=="change";$("view-parse").hidden=view!=="parse";$("view-notify").hidden=view!=="notify";$("view-archive").hidden=view!=="archive";
  $("back-home").hidden=!isCase;
  const c=isCase&&caseOf(view);
  $("h-cases").textContent=c?(c.full||c.name):"履約中案件";
  $("dl-zip").hidden=!(c&&c.items.length);
  document.querySelectorAll("#side [data-view]").forEach(b=>{if(b.dataset.view===view)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});
  attRender();
}
function go(v){
  view=v;try{localStorage.setItem("lvyue-view",v)}catch(e){}
  if(isCaseView(v)){open.add(v);saveOpen()}
  if(mobile())setNav(false);
  render();applyView();window.scrollTo({top:0});
  if(v==="notify")ntOpen();
  if(v==="archive")arOpen();
  if(v==="change")cgOpen();
}
$("side").addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(!b)return;if(b.hasAttribute("data-open-sync"))syncOpen=true;go(b.dataset.view)});
$("back-home").addEventListener("click",()=>go("home"));

$("brand-home").addEventListener("click",()=>{open.clear();saveOpen();syncOpen=false;
  attWrapOpen=false;try{localStorage.setItem("lvyue-att-open","0")}catch(e){}
  const ab=$("view-att");if(ab)ab.querySelectorAll("details[open]").forEach(d=>d.open=false);
  go("home");renderSync();attRender()});
function renderNav(){
  if(navDrag)return;
  $("nav-cases").innerHTML=CASES.length?CASES.map(c=>{
    return \`<button class="nav-i" type="button" data-view="\${esc(c.url)}" style="--cc:\${c.color}" title="\${esc((c.full||c.name)+"｜"+c.status[0]+(CASES.length>1?"｜久按可拖曳調整順序":""))}"><span class="nav-dot"></span><span class="t">\${esc(c.name)}</span></button>\`}).join(""):'<div class="nav-note">目前沒有履約中的案件</div>';
}


const ORDER_KEY="lvyue-case-order";
let navDrag=null;
function applyCaseOrder(o){
  if(!o){o=[];try{o=JSON.parse(localStorage.getItem(ORDER_KEY)||"[]")||[]}catch(e){}}
  if(!Array.isArray(o)||!o.length)return;
  const ix=new Map(o.map((u,i)=>[u,i])),at=c=>ix.has(c.url)?ix.get(c.url):-1;
  CASES=CASES.map((c,i)=>({c,i})).sort((a,b)=>at(a.c)-at(b.c)||a.i-b.i).map(x=>x.c);
}
function saveCaseOrder(urls){
  try{localStorage.setItem(ORDER_KEY,JSON.stringify(urls))}catch(e){}
  applyCaseOrder(urls);render();
}
(()=>{
  const box=$("nav-cases"),HOLD=400,SLOP=8;
  let el=null,ptr=null,timer=0,sx=0,sy=0,grab=0,before="",block=false;
  const order=()=>[...box.querySelectorAll(".nav-i[data-view]")].map(b=>b.dataset.view);
  const listen=on=>["pointermove","pointerup","pointercancel"].forEach((n,i)=>document[on?"addEventListener":"removeEventListener"](n,i?end:move));
  function start(){
    timer=0;navDrag=el;el.classList.add("drag");
    try{el.setPointerCapture(ptr)}catch(e){}
    try{navigator.vibrate&&navigator.vibrate(15)}catch(e){}
  }
  function move(e){
    if(e.pointerId!==ptr)return;
    if(!navDrag){if(Math.hypot(e.clientX-sx,e.clientY-sy)>SLOP)end(e);return}
    const h=el.offsetHeight,b=box.getBoundingClientRect();
    const top=Math.max(b.top,Math.min(b.bottom-h,e.clientY-grab)),mid=top+h/2;
    const c=x=>{const r=x.getBoundingClientRect();return r.top+r.height/2};
    for(let p;(p=el.previousElementSibling)&&mid<c(p);)box.insertBefore(el,p);
    for(let n;(n=el.nextElementSibling)&&mid>c(n);)box.insertBefore(n,el);
    el.style.transform="";
    el.style.transform=\`translateY(\${top-el.getBoundingClientRect().top}px)\`;
  }
  function end(e){
    if(e&&e.pointerId!==ptr)return;
    clearTimeout(timer);timer=0;listen(false);
    const was=navDrag;
    if(was){
      el.classList.remove("drag");el.style.transform="";navDrag=null;
      block=true;setTimeout(()=>{block=false},80);
    }
    el=null;ptr=null;
    if(was){const u=order();if(u.join("\\n")!==before)saveCaseOrder(u)}
  }
  box.addEventListener("pointerdown",e=>{
    const b=e.target.closest(".nav-i[data-view]");
    if(!b||el||e.button!==0||order().length<2)return;
    el=b;ptr=e.pointerId;sx=e.clientX;sy=e.clientY;grab=e.clientY-b.getBoundingClientRect().top;before=order().join("\\n");
    timer=setTimeout(start,HOLD);listen(true);
  });
  box.addEventListener("click",e=>{if(block){e.preventDefault();e.stopPropagation()}},true);
  box.addEventListener("touchmove",e=>{if(navDrag&&e.cancelable)e.preventDefault()},{passive:false});
  box.addEventListener("contextmenu",e=>{if(navDrag||timer)e.preventDefault()});
  box.addEventListener("keydown",e=>{
    if(!e.altKey||(e.key!=="ArrowUp"&&e.key!=="ArrowDown"))return;
    const b=e.target.closest(".nav-i[data-view]");if(!b)return;
    const u=order(),i=u.indexOf(b.dataset.view),j=i+(e.key==="ArrowUp"?-1:1);
    if(j<0||j>=u.length)return;
    e.preventDefault();[u[i],u[j]]=[u[j],u[i]];saveCaseOrder(u);
    const nb=[...box.querySelectorAll(".nav-i[data-view]")].find(x=>x.dataset.view===b.dataset.view);if(nb)nb.focus();
  });
})();

function render(){
  renderNav();
  if(isCaseView(view)&&!CASES.some(c=>c.url===view))view="home";
  applyView();renderSync();
  if(view==="notify"&&NT.cfg)renderNotify();
  if(view==="archive")arRender();
  if(view==="change"&&!cgFocus())cgRender();
  if(!CASES.length){$("rows").innerHTML='<div class="state">目前沒有履約中的案件。用左側選單的「新案解析」建立第一個案件。</div>';return}
  const out=[];
  (isCaseView(view)?CASES.filter(c=>c.url===view):CASES).forEach(c=>{
    const exp=open.has(c.url),g=[];
    const k1=esc(c.url);
    if(!c.items.length){
      g.push(\`<div class="tr lv1 cols" role="button" tabindex="0" data-k="\${k1}" aria-expanded="\${exp}"><div class="nm">\${CHEV}<span class="nm-t"><span class="case-pill">\${esc(c.name)}</span><small>\${c.no?\`<span class="num">\${esc(c.no)}</span> · \`:""}尚未建立契約基準</small></span></div><span class="vendor">\${esc(c.vendor)}</span><span class="amt \${c.amount?"num":"dim"}">\${c.amount?money(c.amount):"—"}</span><span class="vendor">尚無契約基準</span>\${pill(c.status)}</div>\`);
      if(exp)g.push(\`<div class="empty-row">還沒有契約基準。用「新案解析」上傳契約、需求說明書與經費分析，解析完會在這裡出現各階段。 <button class="link" type="button" data-goto="\${k1}">前往新案解析</button></div>\`);
    }else{

      const s=caseStat(c),cv=isCaseView(view);

      const info=cv?caseInfo(c):\`<small>\${c.period?\`履約 <span class="num">\${c.period}</span>\`:""}</small>\`;
      g.push(\`<div class="tr lv1 cols\${cv?" big":""}" role="button" tabindex="0" data-k="\${k1}" aria-expanded="\${exp}"><div class="nm">\${CHEV}<span class="nm-t"><span class="case-pill">\${esc(c.name)}</span>\${c.no?\`<span class="cnt num">\${esc(c.no)}</span>\`:""}\${cv?\`<button type="button" class="cdot" data-color="\${k1}" style="background:\${c.color}" title="更換代表色" aria-label="更換代表色"></button>\`:""}\${(c.events||[]).some(e=>e.open)?\`<span class="cnt">契約外進行中 \${c.events.filter(e=>e.open).length}</span>\`:""}\${info}\${cv?(nextNode(c)?\`<div class="next-node">\${nextNode(c)}</div>\`:""):\`<small>\${nextNode(c)}</small>\`}\${c.more?'<small class="flag">契約基準筆數過多，可能沒有全部列出</small>':""}</span></div>\${cv?\`<button type="button" class="vendor ed-btn" data-pay="\${k1}" title="設定匯款資訊">\${esc(c.vendor)||"（設定廠商）"}</button>\`:\`<span class="vendor">\${esc(c.vendor)}</span>\`}\${cv?\`<button type="button" class="amt num ed-btn" data-amt="\${k1}" title="修改金額">\${money(c.amount)}</button><button type="button" class="ed-btn" data-wt="\${k1}" title="設定各階段占全案進度">\${prog(s)}</button>\`:\`<span class="amt num">\${money(c.amount)}</span>\${prog(s)}\`}\${pill(c.status)}</div>\`);
      if(exp)c.stages.forEach(st=>{
        const k=esc(c.url+"|"+st.name),e2=open.has(c.url+"|"+st.name),ss=stat(st.units);
        if(st.empty)ss.pill=["待補","p-new"];
        g.push(\`<div class="tr lv2 cols" role="button" tabindex="0" data-k="\${k}" aria-expanded="\${e2}"><div class="nm">\${CHEV}<span class="nm-t"><b>\${esc(st.name)}</b><span class="cnt">\${ss.done}/\${ss.total}</span></span></div><span></span><span class="amt num \${ss.amt?"":"dim"}">\${ss.amt?money(ss.amt):"—"}</span>\${prog(ss)}\${pill(ss.pill)}</div>\`);
        if(e2&&st.empty)g.push(\`<div class="empty-row">還沒有保固事項。保固只要兩列：「保固：保固期滿」（推算依據寫「保固起算日＋12個月－1日」）與「保固：退還保固保證金」（推算依據寫「保固期滿＋30日」）；保固範圍與修復時限等義務寫在保固期滿那一列的備註。保固期間定期的工作用「保固：工作名稱 第N次」，進入保固期前會收成一列。</div>\`);
        let prevOther=false;
        if(e2)st.units.forEach(it=>{
          if(it.review&&prevOther){prevOther=false;it._sep=true}
          const p=it.st==="done"?(doneLate(it)?["逾期完成","p-warn"]:["已完成","p-done"]):it.st==="chg"?["已變更","p-todo"]:openLate(it)?["已逾期","p-warn"]:it.st==="run"?["進行中","p-run"]:it.date&&it.date<TODAY?["推算日已過","p-todo"]:["未開始","p-todo"];
          if(it.review){
            const steps=it.review.map(x=>{const cls=x.st==="done"?"g":x.st==="run"?"b":"n";const d=dueText(x);
              return \`<button type="button" class="step \${cls}\${drafted(c,x,draftKey(x))?" dr":""}" data-done="\${esc(x.url)}" data-stage="\${esc(st.name)}" data-st="\${x.st}"\${x._step?\` data-step="\${x._step}" data-parent="\${esc(x._parent)}"\`:""} title="\${x.st==="done"?"修改完成日期":drafted(c,x,draftKey(x))?"已擬過稿：再擬稿或回報完成日期":"擬稿或回報完成日期"}"><b>\${x._lab||stepOf(x)||STEP_NAME[sub(x)]}</b>\${d?\`<span class="sd">\${esc(d)}</span>\`:""}</button>\`}).join('<span class="arr" aria-hidden="true">→</span>');
            const allDone=it.review.length&&it.review.every(x=>x.st==="done");
            g.push(\`<div class="tr lv3 rv\${it._sep?" sep":""}"><div class="nm-t"><div class="nm-t wide">\${allDone?\`<button type="button" class="item-btn" data-hist="\${esc(it.url)}" title="看公文歷程">\${esc(it.name)}</button>\`:\`<span>\${esc(it.name)}</span>\`}\${it.amt?\`<span class="amt num">\${money(it.amt)}</span>\`:""}</div><div class="chain">\${steps||'<span class="sd">已變更</span>'}</div></div>\${pill(p)}</div>\`);
            return;
          }
          const firstMain=!it.other&&prevOther;prevOther=!!it.other;
          g.push(\`<div class="tr lv3 rv\${it.other?" oth":""}\${firstMain?" sep":""}"><div class="nm-t wide">\${(t=>it.n?\`<span>\${t}</span>\`:\`<button type="button" class="item-btn\${drafted(c,it,"擬稿")?" dr":""}" data-done="\${esc(it.url)}" data-stage="\${esc(st.name)}" title="回報完成日期">\${t}</button>\`)(esc((it.other&&!/^優規：/.test(it.name)?"其他：":"")+oneLine(it)))}\${it.amt?\`<span class="amt num">\${money(it.amt)}</span>\`:""}</div>\${pill(p)}</div>\`);
        });
      });

      if(exp&&(c.events||[]).length){
        const kk=c.url+"|契約外事項",e2=open.has(kk),on=c.events.filter(e=>e.open).length;
        g.push(\`<div class="tr lv2 cols" role="button" tabindex="0" data-k="\${esc(kk)}" aria-expanded="\${e2}"><div class="nm">\${CHEV}<span class="nm-t"><b>契約外事項</b><span class="cnt">\${c.events.length} 件</span></span></div><span></span><span class="amt dim">—</span><span class="vendor">不計入進度</span>\${pill(on?[\`進行中 \${on} 件\`,"p-run"]:["皆已結案","p-done"])}</div>\`);
        if(e2)c.events.forEach(ev=>g.push(evtHtml(ev)));
      }
    }
    out.push(\`<div class="grp" style="--cc:\${c.color}">\${g.join("")}</div>\`);
  });
  $("rows").innerHTML=out.join("");
}
function toggle(k){open.has(k)?open.delete(k):open.add(k);saveOpen();render();const el=[...document.querySelectorAll("[data-k]")].find(x=>x.dataset.k===k);if(el)el.focus()}
$("rows").addEventListener("click",e=>{
  const sb=e.target.closest("[data-start]");if(sb){startOpen(sb.dataset.start);return}
  const ab=e.target.closest("[data-amt]");if(ab){csOpen("amt",ab.dataset.amt);return}
  const wb=e.target.closest("[data-wt]");if(wb){csOpen("wt",wb.dataset.wt);return}
  const cb=e.target.closest("[data-color]");if(cb){csOpen("color",cb.dataset.color);return}
  const pb=e.target.closest("[data-pay]");if(pb){csOpen("pay",pb.dataset.pay);return}
  const hb=e.target.closest("[data-hist]");if(hb){openHist(hb.dataset.hist);return}
  const dn=e.target.closest("[data-done]");if(dn){openDone(dn.dataset.done,dn.dataset.stage,dn.dataset.step?{step:dn.dataset.step,parent:dn.dataset.parent}:null,dn.dataset.st==="done"&&dn.classList.contains("step"));return}
  const et=e.target.closest("[data-evt-toggle]");if(et){evtToggle(et.dataset.evtToggle);return}
  if(e.target.closest("a"))return;
  const g=e.target.closest("[data-goto]");
  if(g){go("parse");const c=caseOf(g.dataset.goto);if(c&&!PF.busy&&!PF.written){$("new-name").value=c.name;if(c.vendor)$("new-vendor").value=c.vendor;pReset()}return}
  const r=e.target.closest("[data-k]");if(r)toggle(r.dataset.k);
});
$("rows").addEventListener("keydown",e=>{const r=e.target.closest("[data-k]");if(r&&e.target===r&&(e.key==="Enter"||e.key===" ")){e.preventDefault();toggle(r.dataset.k)}});
$("expand-all").addEventListener("click",()=>{CASES.filter(c=>!isCaseView(view)||c.url===view).forEach(c=>{open.add(c.url);c.stages.forEach(s=>open.add(c.url+"|"+s.name));open.add(c.url+"|契約外事項")});saveOpen();render()});
$("collapse-all").addEventListener("click",()=>{open.clear();saveOpen();render()});
$("refresh").addEventListener("click",()=>{if(mcp){load(true);attLoad()}});
function evtHtml(ev){
  const late=ev.open&&ev.due&&ev.due<TODAY,p=!ev.open?["已結案","p-done"]:late?["已逾期","p-warn"]:["進行中","p-run"];
  return \`<div class="tr lv3 rv"><div class="nm-t"><div class="ev-top"><span class="tag">\${esc(ev.type)}</span><b>\${esc(ev.name)}</b>\${ev.open&&ev.due?\`<span class="tag due">期限 \${rocS(ev.due)}</span>\`:""}\${ev.link?\`<small>關聯：\${esc(ev.link)}</small>\`:""}</div><ul class="ev-log">\${ev.recs.map(r=>\`<li><span class="num">\${r.date?rocS(r.date):""}</span><span>\${esc(r.label)}\${r.file?\` <small>\${esc(r.file)}</small>\`:""}</span></li>\`).join("")}</ul><div class="ev-acts"><button class="link" type="button" data-evt-toggle="\${esc(ev.url)}">\${ev.open?"標為結案":"重新開啟"}</button></div></div>\${pill(p)}</div>\`;
}
async function evtToggle(url){
  const ev=EVENTS.find(e=>e.url===url);if(!ev||!mcp)return;
  try{await notionUpdate(url,{"狀態":ev.open?"已結案":"進行中"});toast(\`「\${ev.name}」\${ev.open?"已標為結案":"已重新開啟"}\`);load(true)}
  catch(e){toast(errText(e))}
}




function payOf(c){try{const o=JSON.parse((c.raw&&c.raw["匯款資訊"])||"");return o&&typeof o==="object"?o:{}}catch(e){return {}}}
function weightsOf(c){try{const w=JSON.parse((c.raw&&c.raw["進度權重"])||"");return w&&typeof w==="object"&&!Array.isArray(w)?w:null}catch(e){return null}}
const progStages=c=>c.stages.filter(x=>x.name!=="保固服務"&&x.units.some(u=>u.st!=="chg"));
function caseStat(c){
  const st=progStages(c),s=stat(st.flatMap(x=>x.units)),w=weightsOf(c);
  if(w){let tw=0,acc=0;st.forEach(x=>{const v=+w[x.name]||0;if(v>0){tw+=v;acc+=v*stat(x.units).pct}});if(tw>0)s.pct=Math.round(acc/tw)}
  return s;
}
function caseInfo(c){
  const s=c.start||{},R=d=>d?\`<span class="num">\${roc(d)}</span>\`:'<span class="dim">—</span>';
  const it=(k,v)=>\`<div><dt>\${k}</dt><dd>\${v}</dd></div>\`;
  return \`<dl class="case-info">\${[
    c.full&&it("案件全名",esc(c.full)),
    it("履約期間",c.period?\`<span class="num">\${c.period}</span>\`:'<span class="dim">—</span>'),
    it("決標日",R(s.award)),it("契約生效日",R(s.eff)),
    it("起算點",startBtn(c,true))
  ].filter(Boolean).join("")}</dl>\`;
}
let CS=null;
function csOpen(kind,url){
  const c=caseOf(url);if(!c||!mcp)return;
  CS={kind,c};$("cs-err").hidden=true;$("cs-ok").disabled=false;$("cs-reset").hidden=kind==="amt"||kind==="pay";
  const b=$("cs-body");
  if(kind==="amt"){
    $("cs-title").textContent=\`\${c.name}｜金額\`;
    const rows=c.stages.flatMap(st=>st.items.filter(i=>i.type==="付款期"&&i.st!=="chg").map(i=>({st:st.name,i})));
    b.innerHTML=\`<label class="cs-row"><span>契約總價</span><input type="number" min="0" step="1" data-cs="total" value="\${c.amount??""}"></label>\`
      +(rows.length?rows.map(({st,i})=>\`<label class="cs-row"><span>\${esc(st)}<small>\${esc(i.name.replace(/^第\\d+期[：:]\\s{0,}/,""))}</small></span><input type="number" min="0" step="1" data-cs-url="\${esc(i.url)}" data-old="\${i.amt??""}" value="\${i.amt??""}"></label>\`).join(""):'<p class="sub-t">契約基準沒有付款期的列。</p>')
      +'<p class="cs-sum" id="cs-sum"></p>';
  }else if(kind==="pay"){

    $("cs-title").textContent=\`\${c.name}｜廠商與匯款資訊\`;
    const P=payOf(c),f=(k,lab,v,ph)=>\`<label class="cs-row"><span>\${lab}</span><input type="text" data-cs-f="\${k}" value="\${esc(v||"")}" placeholder="\${ph}"></label>\`;
    b.innerHTML=f("vendor","廠商名稱",c.vendor,"廠商全名")+f("統一編號","統一編號",P.統一編號,"8 碼")+f("受款人","受款人（戶名）",P.受款人,"與存摺戶名相同")+f("金融機構","金融機構",P.金融機構,"○○銀行○○分行")+f("帳號","帳號",P.帳號,"");
  }else if(kind==="wt"){
    $("cs-title").textContent=\`\${c.name}｜各階段占全案進度\`;
    const st=progStages(c),w=weightsOf(c),tot=st.reduce((n,x)=>n+x.units.filter(u=>u.st!=="chg").length,0)||1;
    b.innerHTML=st.map(x=>{const def=Math.round(x.units.filter(u=>u.st!=="chg").length/tot*100);const v=w?(+w[x.name]||0):def;
      return \`<label class="cs-row"><span>\${esc(x.name)}<small>目前 \${stat(x.units).pct}%</small></span><span class="cs-pct"><input type="number" min="0" max="100" step="1" data-cs-st="\${esc(x.name)}" value="\${v}">%</span></label>\`}).join("")+'<p class="cs-sum" id="cs-sum"></p>';
  }else{
    $("cs-title").textContent=\`\${c.name}｜代表色\`;
    const PAL=["#6D3FD4","#0E8A7A","#D9641E","#C0307A","#2F6FB5","#7A8494","#1E8A55","#B42318","#B7791F","#0891B2","#4F46E5","#9333EA"];
    const cur=/^#/.test(c.color)?c.color.toUpperCase():"";
    b.innerHTML=\`<div class="cs-pal">\${PAL.map(h=>\`<button type="button" class="sw big\${h===cur?" on":""}" data-cs-hex="\${h}" style="background:\${h}" aria-label="\${h}"></button>\`).join("")}</div><label class="cs-row cs-end"><span>自訂</span><input type="color" data-cs="hex" value="\${(cur||"#2F6FB5").toLowerCase()}"></label>\`;
  }
  csSum();$("cs-dlg").showModal();
}
function csSum(){
  const el=$("cs-sum");if(!el||!CS)return;
  if(CS.kind==="amt"){const t=[...$("cs-body").querySelectorAll("[data-cs-url]")].reduce((n,x)=>n+(+x.value||0),0),tot=+$("cs-body").querySelector('[data-cs="total"]').value||0;
    el.innerHTML=\`各期合計 <b class="num">\${money(t)}</b>\${tot&&t&&t!==tot?\`　<span class="flag">與契約總價差 \${money(Math.abs(tot-t))}</span>\`:""}\`}
  else if(CS.kind==="wt"){const t=[...$("cs-body").querySelectorAll("[data-cs-st]")].reduce((n,x)=>n+(+x.value||0),0);el.innerHTML=\`合計 <b class="num">\${t}%</b>\${t!==100?'　<span class="flag">要等於 100%</span>':""}\`}
}
$("cs-body").addEventListener("input",csSum);
$("cs-body").addEventListener("click",e=>{const h=e.target.closest("[data-cs-hex]");if(!h)return;$("cs-body").querySelectorAll(".sw.on").forEach(x=>x.classList.remove("on"));h.classList.add("on");$("cs-body").querySelector('[data-cs="hex"]').value=h.dataset.csHex.toLowerCase()});
$("cs-close").addEventListener("click",()=>$("cs-dlg").close());
async function csSave(reset){
  if(!CS||!mcp)return;const {kind,c}=CS,err=$("cs-err"),fail=m=>{err.textContent=m;err.hidden=false;$("cs-ok").disabled=false};
  $("cs-ok").disabled=true;err.hidden=true;
  try{
    if(kind==="amt"){
      const tot=$("cs-body").querySelector('[data-cs="total"]').value;
      if(String(tot)!==String(c.amount??""))await notionUpdate(c.url,{"契約總價":tot===""?null:Number(tot)});
      for(const x of $("cs-body").querySelectorAll("[data-cs-url]"))if(x.value!==x.dataset.old)await notionUpdate(x.dataset.csUrl,{"金額":x.value===""?null:Number(x.value)});
      toast("已更新金額");
    }else if(kind==="pay"){
      const v={};$("cs-body").querySelectorAll("[data-cs-f]").forEach(x=>v[x.dataset.csF]=x.value.trim());
      const P={統一編號:v["統一編號"],受款人:v["受款人"],金融機構:v["金融機構"],帳號:v["帳號"]};
      await notionUpdate(c.url,{"廠商":v.vendor,"匯款資訊":Object.values(P).some(Boolean)?JSON.stringify(P):""});toast("已更新廠商與匯款資訊");
    }else if(kind==="wt"){
      if(reset)await notionUpdate(c.url,{"進度權重":""});
      else{const o={};let t=0;$("cs-body").querySelectorAll("[data-cs-st]").forEach(x=>{const v=Math.max(0,Math.round(+x.value||0));o[x.dataset.csSt]=v;t+=v});
        if(t!==100)return fail(\`合計是 \${t}%，要等於 100%。\`);
        await notionUpdate(c.url,{"進度權重":JSON.stringify(o)})}
      toast(reset?"進度改回依項目數計算":"已更新各階段進度比例");
    }else{
      await notionUpdate(c.url,{"代表色":reset?"":$("cs-body").querySelector('[data-cs="hex"]').value.toUpperCase()});toast(reset?"代表色改回預設":"已更新代表色");
    }
    $("cs-dlg").close();CS=null;load(true);
  }catch(x){fail("寫入 試算表 失敗："+((x&&x.message)||(x&&x.code)||"未知錯誤"))}
}
$("cs-form").addEventListener("submit",e=>{e.preventDefault();csSave(false)});
$("cs-reset").addEventListener("click",()=>csSave(true));

function startBtn(c,short){
  const s=c.start||{},t=s.kind?\`\${short?"":"起算："}\${s.kind}\${s.date?\` <span class="num">\${roc(s.date)}</span>\`:"（日期未填）"}\`:"起算點未設定";
  return \`<button class="link" type="button" data-start="\${esc(c.url)}">\${t}</button>\`;
}
let sdCase=null;
function startOpen(url){
  const c=caseOf(url);if(!c)return;sdCase=c;const s=c.start||{};
  $("sd-kind").value=s.kind||"";$("sd-award").value=s.award||"";$("sd-eff").value=s.eff||"";$("sd-fix").value=s.fix||"";$("sd-rule").value=s.rule||"";
  $("sd-fix-f").hidden=$("sd-kind").value!=="指定日期";$("sd-err").hidden=true;$("sd-ok").disabled=false;
  $("start-dlg").showModal();
}
$("sd-kind").addEventListener("change",()=>{$("sd-fix-f").hidden=$("sd-kind").value!=="指定日期"});
$("sd-close").addEventListener("click",()=>$("start-dlg").close());
$("start-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!sdCase||!mcp)return;
  const pr={},dt=(k,v)=>{if(isoOk(v)){pr[\`date:\${k}:start\`]=v;pr[\`date:\${k}:is_datetime\`]=0}else pr[\`date:\${k}:start\`]=null};
  dt("決標日",$("sd-award").value);dt("契約生效日",$("sd-eff").value);dt("指定起算日",$("sd-kind").value==="指定日期"?$("sd-fix").value:"");
  pr["起算點"]=$("sd-kind").value||null;pr["起算規定"]=$("sd-rule").value.trim();
  $("sd-ok").disabled=true;
  try{await notionUpdate(sdCase.url,pr);$("start-dlg").close();toast("已更新起算點");load(true)}
  catch(err){$("sd-err").textContent="寫入 試算表 失敗："+((err&&err.message)||(err&&err.code)||"未知錯誤");$("sd-err").hidden=false;$("sd-ok").disabled=false}
});




let ddCur=null;
const stepDateLab=S=>S.kind==="review"?"審查簽決行日":S.kind==="pay"?(S.n===1?"查驗付款簽決行日":"付款通知函發文日"):"收到成果日期";
function openDone(url,stage,stp,stepDone){
  const f=findAny(url);if(!f){toast("找不到這一項，請按「重新整理」後再試");return}
  const {c,it}=f,lab=dateLabel(subLabel(it,stage||""));

  ddCur={c,it,lab,pick:"item",stage:stage||""};

  if(stp){const pd=c.items.find(x=>x.url===stp.parent)||it;const ci=/^pay[12]$/.test(stp.step)?{kind:"pay",n:+stp.step.slice(3)}:stp.step==="deliv1"?{kind:"deliv",n:1}:chainInfo(it);
    if(ci){ddCur.step={d:pd,kind:ci.kind,n:ci.n,label:stepLabel(ci.kind,ci.n)};ddCur.lab=stepDateLab(ci)}}

  if(!initKind(it,ddCur.step))ddCur.pick="";

  if(!ddCur.step&&it.st==="done"&&!stepDone)ddCur.pick="doneItem";

  if(stepDone)ddCur.pick="";
  const S=ddCur.step;$("dd-rv").hidden=!(S&&S.kind==="review");$("dd-res").value="pass";$("dd-due-f").hidden=true;$("dd-due").value="";
  $("dd-date-lab").textContent=S?ddCur.lab:it.st==="done"||stepDone?"修改完成日期":"完成日期";

  $("dd-title").textContent=S?\`\${delivBase(S.d)}｜\${S.label}\`:it.name.replace(/\\s*[（(]\\s*(\\d{3}\\s*\\x2F\\s*\\d{1,2}\\s*\\x2F\\s*\\d{1,2}|\\d{3}\\s*年[^）)]*)\\s*[）)]\\s*$/,"");
  $("dd-date").value=(S&&S.kind==="deliv"&&S.n===1?S.d.actual:S&&S.kind==="pay"&&S.n===2&&it.url===S.d.url?"":it.actual)||TODAY;
  ddDisarm();$("dd-ok").disabled=false;
  $("dd-err").hidden=true;
  ddMode(ddCur.pick?"pick":"time");
  ddPickRender();
  $("done-dlg").showModal();
  if(!ddCur.pick){$("dd-date").focus();return}
  ddFocusPick();
}

function openHist(url){
  const f=findAny(url);if(!f){toast("找不到這一項，請按「重新整理」後再試");return}
  const {c,it}=f,labs=new Map();
  labs.set(pid(it.url),(it.review&&it.review[0]&&it.review[0]._lab)||"成果繳交");
  (it.review||[]).forEach(x=>{const l=x._lab||stepOf(x)||STEP_NAME[sub(x)]||"";if(x.url&&!labs.has(pid(x.url)))labs.set(pid(x.url),l)});
  ddCur={c,it,lab:"實際日期",pick:"histOnly",hist:{urls:[...labs.keys()].map(k=>k),labs}};
  $("dd-rv").hidden=true;$("dd-due-f").hidden=true;
  $("dd-title").textContent=\`\${it.name.replace(/\\s*[（(]\\s*(\\d{3}\\s*\\x2F\\s*\\d{1,2}\\s*\\x2F\\s*\\d{1,2}|\\d{3}\\s*年[^）)]*)\\s*[）)]\\s*$/,"")}｜公文歷程\`;
  ddDisarm();$("dd-err").hidden=true;
  ddMode("pick");$("done-dlg").classList.add("wide");ddPickRender();$("done-dlg").showModal();
}


function docHist(it){
  if(!sheetReady)return \`<div class="dd-hist"><p class="sub-t">\${esc(sheetErr||"正在讀取工作橋接表…")}</p></div>\`;
  const ks=new Set((it.urls||[it.url]).map(pid)),labs=it.labs||new Map();
  const typ=o=>/簽/.test(o.kind||"")?1:fromOwn(o)?2:0;
  const dt=o=>typ(o)===1?(toIso(o.okDate)||toIso(o.docDate)||toIso(o.fDate)):(toIso(o.docDate)||toIso(o.fDate)||toIso(o.okDate));
  const rows=SROWS.filter(o=>o.link&&ks.has(pid(o.link))).map(o=>({o,t:typ(o),d:dt(o)})).sort((a,b)=>(a.d||"9").localeCompare(b.d||"9")||a.t-b.t);
  if(!rows.length)return \`<div class="dd-hist"><p class="sub-t">進度對帳裡沒有對到這一項的公文。</p></div>\`;
  const TL=["廠商來函","機關簽文","機關回函"],DL=["發文日期","簽核日期","發文日期"];
  const lb=o=>(String(o.okSub||"").match(/｜\\s*([^｜]+)$/)||[])[1]||labs.get(pid(o.link))||"";
  return \`<div class="dd-hist">\${rows.map(({o,t,d})=>\`<div class="dh-i"><b>\${lb(o)?\`\${esc(lb(o))}｜\`:""}\${TL[t]}</b><dl>
<dt>\${t===1?"簽文單位":"發文機關"}</dt><dd>\${esc(o.from||"—")}</dd>
<dt>\${DL[t]}</dt><dd class="num">\${d?roc(d):"—"}</dd>
<dt>文號</dt><dd class="num">\${esc(o.docNo||o.agNo||"—")}</dd>
<dt>檔案</dt><dd>\${esc([o.fCase,o.fStage].filter(Boolean).join(" / "))}\${o.fCase||o.fStage?" / ":""}<b>\${esc(o.file||"—")}</b></dd></dl></div>\`).join("")}</div>\`;
}
const ddFocusPick=()=>{const b=$("dd-pick").querySelector("button");if(b)b.focus()};
function ddMode(m){
  $("dd-pick").hidden=m!=="pick";$("dd-time").hidden=m!=="time";$("dd-eng").hidden=m!=="eng";
  if(m!=="eng")$("done-dlg").classList.remove("wide");
  $("dd-back").hidden=!(m==="time"&&ddCur&&ddCur.pick);
}
function ddPickRender(){
  const box=$("dd-pick");if(!ddCur||!ddCur.pick){box.innerHTML="";return}
  const o=(dd,b,s)=>\`<button type="button" class="dd-opt" data-dd="\${dd}"><b>\${b}</b><small>\${s}</small></button>\`;
  if(ddCur.pick==="item"&&!ddCur.step&&isPerfBond(ddCur.it)){box.innerHTML=o("eng-b1","擬稿－送回收據（簽稿併陳）","擬簽與函稿：簽陳廠商已繳納履約保證金，函送收據給廠商")+o("eng-b2","擬稿－簽備查","擬簽：簽陳廠商已繳納履約保證金，文陳閱後存查")+o("done","已完成，寫回時間","選完成日期，寫入實際日期，狀態改為已完成");return}
  if(ddCur.pick==="histOnly"){box.innerHTML=docHist(ddCur.hist);return}
  if(ddCur.pick==="doneItem"){$("done-dlg").classList.add("wide");box.innerHTML=o("done","修改完成日期","改契約基準的實際日期")+\`<button type="button" class="dd-opt" data-dd="hist" aria-expanded="\${!!ddCur.hist}"><b>看公文歷程</b><small>這一項的廠商來函、機關簽文、機關回函</small></button>\`+(ddCur.hist?docHist(ddCur.it):"");return}
  if(ddCur.pick==="item"){box.innerHTML=o("eng","簽辦（擬公文）","依範例與這個案件的實際情況擬公文、決定附件，可下載 Word 與公文系統 JSON")+o("done","已完成，寫回時間","選完成日期，寫入實際日期，狀態改為已完成");return}
  box.innerHTML="";
}
$("dd-pick").addEventListener("click",e=>{
  const b=e.target.closest("[data-dd]");if(!b||!ddCur)return;
  const d=b.dataset.dd;
  if(d==="done"){ddMode("time");$("dd-date").focus();return}
  if(d==="hist"){ddCur.hist=!ddCur.hist;ddPickRender();const h=$("dd-pick").querySelector('[data-dd="hist"]');if(h)h.focus();return}
  if(d==="eng-b1"||d==="eng-b2"){const cur=ddCur;engOpen({kind:"item",c:cur.c,it:cur.it,stage:cur.stage,intent:BOND_INTENT[d.slice(4)],step:"",mark:{url:markUrl(cur.it),key:"擬稿"}});return}
  if(d==="eng"){const cur=ddCur;engOpen({kind:"item",c:cur.c,it:cur.step?cur.step.d:cur.it,stage:cur.stage,intent:initIntent(cur.it,cur.step),step:cur.step?stepCtx(cur.c,cur.step):"",mark:{url:markUrl(cur.it),key:cur.step?cur.step.label:(stepOf(cur.it)||"擬稿")}});return}
});
$("dd-back").addEventListener("click",()=>{ddDisarm();$("dd-err").hidden=true;ddMode("pick");ddPickRender();ddFocusPick()});

let ddArm=null;
function ddDisarm(){clearTimeout(ddArm);ddArm=null;const ok=$("dd-ok");ok.classList.remove("armed");ok.textContent="確定"}
$("dd-close").addEventListener("click",()=>$("done-dlg").close());
$("done-dlg").addEventListener("close",()=>{ENG=null;$("done-dlg").classList.remove("wide","big")});
$("done-dlg").addEventListener("close",ddDisarm);
$("dd-date").addEventListener("change",ddDisarm);
$("dd-res").addEventListener("change",()=>{ddDisarm();$("dd-due-f").hidden=$("dd-res").value!=="fix"});
$("done-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!ddCur||$("dd-time").hidden)return;
  const err=$("dd-err"),ok=$("dd-ok"),date=$("dd-date").value,{it,lab}=ddCur;
  const fail=m=>{err.textContent=m;err.hidden=false};
  if(!date)return fail("請填日期。");
  if(!mcp)return fail("這個檢視讀不到 試算表，請重新整理頁面。");
  if(!ddArm){err.hidden=true;ok.classList.add("armed");ok.textContent="確定送出";ddArm=setTimeout(ddDisarm,5000);return}
  const S=ddCur.step,res=S&&S.kind==="review"?$("dd-res").value:"",due=$("dd-due").value;
  if(res==="fix"&&!due)return fail("要修正時請填修正成果期限（審查簽寫的期限）。");
  clearTimeout(ddArm);ddArm=null;ok.classList.remove("armed");
  const label="確定";ok.disabled=true;ok.textContent="寫入中…";err.hidden=true;
  if(S){
    try{const msg=await applyStep(ddCur.c,S.d,S.kind,S.n,date,{res,due,src:"網頁回報"});$("done-dlg").close();ddCur=null;toast(msg);load(true)}
    catch(x){ok.disabled=false;ok.textContent=label;fail(errText(x))}
    return;
  }
  try{
    await rowSave(ddCur.c,it,{...dateProp("實際日期",date),"狀態":"已完成","備註":appendMemo(it.memo,\`\${+T.month}/\${+T.day} 網頁回報：\${lab} \${rocS(date)}\`)});
    $("done-dlg").close();ddCur=null;
    toast(\`已回報「\${it.name}」\${lab==="實際日期"?"完成日期":lab} \${rocS(date)}，狀態改為已完成\`);
    load(true);
  }catch(x){ok.disabled=false;ok.textContent=label;fail(errText(x))}
});





// 寫一列契約基準；暫時的格子（_virt，例如還沒有的驗收紀錄）改成新增一列。回傳該列網址
async function rowSave(c,it,pr){
  if(!it._virt){await notionUpdate(it.url,pr);return it.url}
  const r=await notionCreate(DS_BASE_ID,{"項目":it.name,"類型":it.type||"工作項目","所屬案件":[c.url],...pr});
  return notionUrlIn(r)||"";
}
async function applyStep(c,d,kind,n,date,{res="",due="",src="網頁回報"}={}){
  const md=\`\${+T.month}/\${+T.day}\`,lab=stepLabel(kind,n),done=[];
  const ch=chainOf(c.items,d),find=(k,m)=>ch.find(x=>{const ci=chainInfo(x);return ci.kind===k&&ci.n===m});
  const mk=async(k,m,pr)=>{if(find(k,m))return;const p={"項目":stepRowName(d,k,m),"類型":"工作項目","狀態":"未開始","所屬案件":[c.url],...pr};
    await notionCreate(DS_BASE_ID,p);done.push(\`長出「\${stepLabel(k,m)}」\`)};
  const fin=async(k,m)=>{const r=find(k,m),pr={...dateProp("實際日期",date),"狀態":"已完成"};
    if(r)await notionUpdate(r.url,{...pr,"備註":appendMemo(r.memo,\`\${md} \${src}：\${stepLabel(k,m)} \${rocS(date)}\`)});
    else await notionCreate(DS_BASE_ID,{"項目":stepRowName(d,k,m),"類型":"工作項目","所屬案件":[c.url],"備註":\`\${md} \${src}：\${stepLabel(k,m)} \${rocS(date)}\`,...pr})};
  if(kind==="pay"){
    const note=\`\${md} \${src}：查驗付款｜\${lab} \${rocS(date)}\`,pr={...dateProp("實際日期",date),"狀態":"已完成"};
    if(n===1)await notionUpdate(d.url,{...pr,"備註":appendMemo(d.memo,note)});
    else{const st=c.stages.find(s=>s.items.some(x=>x.url===d.url)),nt=st&&st.items.find(x=>isPayNote(x)&&x.st!=="chg");
      if(nt)await notionUpdate(nt.url,{...pr,"備註":appendMemo(nt.memo,note)});
      else{await notionCreate(DS_BASE_ID,{"項目":\`\${st?st.name:(String(d.name).match(/^\\s*第\\s*\\d+\\s*期/)||["第?期"])[0].replace(/\\s/g,"")}：查驗付款｜通知付款\`,"類型":"工作項目","所屬案件":[c.url],"備註":note,...pr});done.push("長出「通知完成付款」")}}
    return \`已記錄「\${delivBase(d)}」\${lab} \${rocS(date)}\${done.length?"，"+done.join("、"):""}\`;
  }
  if(kind==="deliv"&&n===1){
    await notionUpdate(d.url,{...dateProp("實際日期",date),"狀態":d.st==="done"?"已完成":"進行中","備註":appendMemo(d.memo,\`\${md} \${src}：成果繳交 \${rocS(date)}\`)});
    await mk("review",1,{});
  }else if(kind==="deliv"){
    await fin("deliv",n);await mk("review",n,{});
  }else{
    await fin("review",n);
    if(res==="pass"){await notionUpdate(d.url,{"狀態":"已完成","備註":appendMemo(d.memo,\`\${md} \${src}：\${lab}通過 \${rocS(date)}，查核點完成\`)});done.push("查核點已完成")}
    else if(res==="fix"){await mk("deliv",n+1,due?{...dateProp("期限",due),"備註":\`\${lab}要修正，期限 \${rocS(due)}\`}:{});await mk("review",n+1,{})}
  }
  return \`已記錄「\${delivBase(d)}」\${lab} \${rocS(date)}\${res==="pass"?"（通過）":res==="fix"?"（要修正）":""}\${done.length?"，"+done.join("、"):""}\`;
}






const COL={time:"建檔時間",id:"檔案ID",fCase:"案號資料夾",fStage:"階段資料夾",file:"檔名",fDate:"檔名日期",kind:"文別",cName:"案名（內文）",cNo:"案號（內文）",from:"來文機關／廠商",docNo:"發文字號",docDate:"發文日",subject:"主旨",purpose:"發文目的",sugSub:"建議小項",needDate:"需記日期",gist:"內容重點",fill:"補足期限",status:"處理狀態",okCase:"確認案號",okStage:"確認階段",okSub:"確認小項",okDate:"確認日期",link:"契約基準連結",doneAt:"處理時間",memo:"備註",cand:"對應契約基準",agNo:"機關文號"};
const skey=o=>o.id||("r"+o._row);
const rowOf=k=>SROWS.find(o=>skey(o)===k);
let SROWS=[], SHEAD=[], sheetErr="", sheetReady=false, syncAt=0, syncing=false, ARCH_IDS=new Set();
const SST=new Map(), SHOWN=new Set();
async function getSheet(){
  const t=sheetObjects(await sheetValues(\`\${TAB}!A1:AD\`),COL);
  if(t.head.indexOf(COL.id)<0)throw {code:"bad_sheet"};
  return {head:t.head,rows:t.rows.filter(o=>o.id||o.file)};
}
async function syncLoad(){
  if(!mcp||syncing)return;
  syncing=true;$("sync-refresh").disabled=true;
  try{const s=await getSheet();SHEAD=s.head;SROWS=s.rows;sheetErr="";sheetReady=true;syncAt=Date.now()}
  catch(e){sheetErr=sheetErrText(e)}

  try{const t=await getTpl();if(t)TROWS=t}catch(e){}

  try{await arLoadCmds()}catch(e){}
  finally{syncing=false;$("sync-refresh").disabled=false;renderSync()}
}
const pend=o=>!o.status||o.status==="未處理";


const isTodo=o=>!ARCH_IDS.has(o.id)&&(SHOWN.has(skey(o))||(pend(o)&&!/^否/.test(o.needDate))||routineMiss(o)||bondMiss(o));


const isRoutine=it=>!/^\\s*第/.test(it.name)&&/第\\s*\\d+\\s*次/.test(it.name)&&!/工作會議/.test(it.name);
function routineMiss(o){
  if(!(pend(o)||o.status==="自動略過")||!/^否/.test(o.needDate||"否"))return false;
  const rows=folderRows(matchCase(o),o);
  return rows.length===1&&isRoutine(rows[0])&&!rows[0].actual&&rows[0].st!=="done";
}

// 保證金（履約保證金、保固保證金）資料夾裡的收據、繳納證明常被 AI 判成無關；對到的繳納列還沒記日期時一樣列出來請承辦人確認
const isBondRow=it=>!!it&&(isPerfBond(it)||stepOf(it)==="繳納保固金");
function bondMiss(o){
  if(!(pend(o)||o.status==="自動略過")||!/^否/.test(o.needDate||"否"))return false;
  const c=matchCase(o),f=c&&matchFolder(c,o),it=f&&findItem(c,f.row);
  return isBondRow(it)&&!it.actual&&it.st!=="done";
}
const nz=s=>String(s||"").replace(/[\\s　]+/g,"").toUpperCase();
function matchCase(o){
  const keys=[o.fCase,o.cNo].map(nz).filter(Boolean);
  for(const k of keys){const c=CASES.find(c=>(c.no&&(nz(c.no)===k||k.includes(nz(c.no))||nz(c.no).includes(k)))||nz(c.name)===k);if(c)return c}
  const n=nz(o.cName);
  if(n.length>=4){const c=CASES.find(c=>c.full&&(nz(c.full).includes(n)||n.includes(nz(c.full))));if(c)return c}
  return null;
}
const stageNorm=s=>{s=String(s||"").trim();const m=s.match(/第\\s*(\\d+|[一二三四五六七八九十]+)\\s*期/)||s.match(/^(\\d+)$/);return m?"第"+num(m[1])+"期":s};
function matchStage(c,s){
  if(!c||!s)return "";const t=stageNorm(s);
  const st=c.stages.find(x=>x.name===t)||c.stages.find(x=>t&&(x.name.includes(t)||t.includes(x.name)));
  return st?st.name:"";
}
// 這一期已改用查核點步驟（有「｜審查」等步驟列）時，舊的整期共用審查列（審查、二次繳交、二次審查）不再當小項選：
// 審查要選查核點那一列，再在「步驟」選審查
const hasChain=its=>its.some(y=>isChain(y)&&y.st!=="chg");
const oldRv=(its,x)=>!x.other&&!stepOf(x)&&!isChain(x)&&[2,3,4].includes(sub(x))&&hasChain(its);
// 選單照辦理流程排：成果繳交、審查、二次繳交、二次審查、查驗付款，最後一期接簽主驗～通知付款，其他列放後面（該期的定期工作照舊在最前）
const FLOW_STEPS=[...ACC_STEPS,...PAY_STEPS];
const flowRank=it=>it.other?0:stepOf(it)?10+FLOW_STEPS.indexOf(stepOf(it)):[1,2,3,4,5].includes(sub(it))?sub(it):30;
function subOpts(c,stageName){const st=stageOf(c,stageName);return st?st.items.filter(it=>!isChain(it)&&!isPayNote(it)&&!oldRv(st.items,it)).sort((a,b)=>flowRank(a)-flowRank(b)).map(it=>({it,label:subLabel(it,stageName)})):[]}
function matchSub(c,stageName,sug){
  const opts=subOpts(c,stageName);if(!opts.length)return "";
  const s=String(sug||"").replace(/^\\s*第\\s*\\d+\\s*期\\s*：?/,"").trim();
  if(!s)return "";
  // AI 說是審查、二次繳交、二次審查，而這一期用查核點步驟：對到已收到成果、還沒完成的查核點
  const st=stageOf(c,stageName);
  if(kindOf(s)&&st&&hasChain(st.items)){const dv=opts.map(x=>x.it).filter(x=>!x.other&&!stepOf(x)&&sub(x)===1&&x.st!=="chg"&&x.actual);const d=dv.find(x=>x.st!=="done")||dv[dv.length-1];if(d)return d.url}

  const pick=a=>a.find(x=>!x.it.actual&&x.it.st!=="chg")||a[0];
  const hit=pick(opts.filter(x=>x.label===s))||pick(opts.filter(x=>x.label.includes(s)||s.includes(x.label)));
  return hit?hit.it.url:"";
}

function optText(x,stageName){
  const it=x.it;let t=x.label;
  if(periodic(stageName)&&!it.other&&!stepOf(it)&&sub(it)===1){const b=bareName(it.name);if(b&&b!==t)t+="｜"+b}
  const tail=it.actual?\`已有實際日期 \${rocS(it.actual)}\`:it.st==="chg"?"已變更":t!==x.label&&it.date?\`\${it.kind==="推"?"推算":"期限"} \${rocS(it.date)}\`:"";
  return tail?\`\${t}（\${tail}）\`:t;
}


function folderRows(c,o){
  if(!c||!o.cand)return [];
  const ids=new Set((String(o.cand).match(/https?:\\x2F\\x2F\\S+/g)||[]).map(pid).filter(Boolean));
  return c.items.filter(it=>it.st!=="chg"&&ids.has(pid(it.url)));
}
const kindOf=s=>/二次審查/.test(s)?4:/二次繳交/.test(s)?3:/審查/.test(s)?2:0;
// 驗收付款資料夾（簽主驗～通知付款都登記在這個資料夾）的公文，依公文種類與內容挑步驟
// 先只看主旨、發文目的、檔名（付款簽內文常提到驗收紀錄），挑不出來再加上內容重點與 AI 建議小項
function accPick(o){return accPickIn(o,[o.subject,o.purpose,o.file])||accPickIn(o,[o.subject,o.purpose,o.file,o.gist,o.sugSub])}
function accPickIn(o,ts){
  const t=ts.filter(Boolean).join(" "),sign=/簽/.test(o.kind||"");
  if(/驗收(紀|記)錄/.test(t))return "驗收紀錄";
  if(/主驗/.test(t))return "簽主驗";
  if(sign&&/付款|支付|撥付|撥款|請款/.test(t))return "簽付款";
  if(/繳(納|交)?保固(保證)?金|保固(保證)?金.{0,6}繳/.test(t)&&!/退還|發還|返還/.test(t))return "繳納保固金";
  if(!sign&&fromOwn(o)&&/付款|匯款|匯入|撥付|撥款|撥入|付訖|款項/.test(t))return "通知付款";
  if(/驗收/.test(t))return "辦驗收";
  return "";
}
function matchFolder(c,o){
  const rows=folderRows(c,o);if(!rows.length)return null;
  // 保證金資料夾（繳納與發還登記在同一個資料夾）：內文沒說退還、發還，就對到繳納那一列
  const bond=rows.find(isBondRow);
  if(bond&&rows.every(x=>!stepOf(x)||stepOf(x)==="繳納保固金")&&!/退還|發還|返還|退回|歸還/.test([o.subject,o.purpose,o.file,o.sugSub].join(" "))){const st=c.stages.find(x=>x.items.includes(bond));if(st)return {stage:st.name,row:bond.url}}
  const acc=rows.find(it=>stepOf(it));
  if(acc){const st=c.stages.find(x=>x.items.includes(acc)),k=accPick(o),hit=k&&st&&st.items.find(x=>stepOf(x)===k&&x.st!=="chg");if(hit)return {stage:st.name,row:hit.url}}
  const k=kindOf(o.sugSub||""),plain=rows.filter(it=>!it.other&&!stepOf(it)),deliv=plain.filter(it=>sub(it)===1);
  let it=null;


  if(deliv.length)it=k?deliv.find(x=>x.actual&&x.st!=="done")||deliv.find(x=>x.actual)||deliv[0]:deliv.find(x=>!x.actual)||deliv.find(x=>x.st!=="done")||deliv[0];
  if(!it&&k){it=plain.find(x=>{const s=c.stages.find(g=>g.items.includes(x));return sub(x)===k&&!(s&&oldRv(s.items,x))})||null;if(!it)return null}
  if(!it)it=rows.length===1?rows[0]:null;
  if(!it)return null;
  const st=c.stages.find(x=>x.items.includes(it));
  return st?{stage:st.name,row:it.url}:null;
}


const PLAN_MEMO=new WeakMap();
const planOf=c=>{if(!PLAN_MEMO.has(c))PLAN_MEMO.set(c,folderPlan(c,"x"));return PLAN_MEMO.get(c)};
function fixStage(o,c){
  const fs=String(o.fStage||"");if(!c||!o.cand)return fs;
  const ids=new Set((String(o.cand).match(/https?:\\x2F\\x2F\\S+/g)||[]).map(pid).filter(Boolean));
  const hit=ids.size&&planOf(c).find(f=>f.rows.some(it=>ids.has(pid(it.url))));if(!hit)return fs;
  const seg=fs.split("/"),i=seg.findIndex(x=>/^\\d+-\\d+\\s/.test(x)||/^優規/.test(x));if(i<0)return fs;
  seg[i]=hit.path.split("/").pop();return seg.join("/");
}


function delivNo(c,it,hint){
  const st=c&&c.stages.find(x=>x.items.includes(it));if(!st||!periodic(st.name))return null;
  const list=st.items.filter(x=>!x.other&&!stepOf(x)&&sub(x)===1&&x.st!=="chg").sort((a,b)=>(a.date||"9999").localeCompare(b.date||"9999"));
  const base=sub(it)===1?it:hint&&list.includes(hint)?hint:list.filter(x=>x.actual).pop()||list[list.length-1];
  return {n:+st.name.match(/\\d+/)[0],k:list.indexOf(base)+1,m:list.length,first:base||null};
}


const isMeet=o=>/工作會議/.test(o.sugSub||"")||/工作會議/.test(o.fStage||"");
const occOf=s=>{const m=String(s||"").match(/第\\s*(\\d+|[一二三四五六七八九十]+)\\s*次/);return m?num(m[1]):0};
const meetMonth=it=>{const m=it.name.match(/（\\s*(\\d{3})\\s*年\\s*(\\d{1,2})\\s*月/);return m?\`\${+m[1]+1911}-\${pad2(+m[2])}\`:(it.date||"").slice(0,7)};
function meetRows(c){const out=[];if(c)c.stages.forEach(st=>st.items.forEach(it=>{if(/工作會議/.test(it.name)&&it.st!=="chg")out.push({it,stage:st.name})}));return out}
function matchMeeting(c,o,date){
  const ms=meetRows(c);if(!ms.length)return null;
  const n=occOf(o.sugSub)||occOf(String(o.fStage||"").split("/").pop());
  let hit=n?ms.filter(x=>occOf(x.it.name)===n):[];
  if(hit.length!==1&&date){const ym=date.slice(0,7),h2=(hit.length?hit:ms).filter(x=>meetMonth(x.it)===ym);if(h2.length===1)hit=h2}
  return hit.length===1?hit[0]:null;
}

function autoMatch(c,o,date){
  if(isMeet(o)){const m=matchMeeting(c,o,date);if(m)return {stage:m.stage,row:m.it.url}}
  const rf=rfMatch(c,o);if(rf)return rf;
  const f=matchFolder(c,o);if(f)return f;
  const stage=matchStage(c,o.fStage);return {stage,row:matchSub(c,stage,o.sugSub)};
}
const defDate=o=>(isMeet(o)&&toIso(o.needDate))||toIso(o.fDate)||toIso((o.file.match(/^\\d{6,7}/)||[""])[0])||toIso(o.docDate);

function parseFills(o,c){
  return String(o.fill||"").split(/\\n+/).map(l=>l.trim()).filter(Boolean).map(l=>{
    const p=l.split(/[｜|]/).map(x=>x.trim());
    const stage=matchStage(c,p[0]),date=toIso(p[2]);
    const url=matchSub(c,stage,p[1]),it=findItem(c,url);
    return {raw:l,stage,subTxt:p[1]||"",date,quote:p.slice(3).join("｜"),url,it,on:!!(it&&date&&it.kind!=="期")};
  });
}
function stOf(o){
  const k=skey(o);let s=SST.get(k);
  if(!s&&casesReady){
    const c=matchCase(o),date=defDate(o),{stage,row}=autoMatch(c,o,date);
    s={caseUrl:c?c.url:"",stage,rowUrl:row,date,fills:parseFills(o,c),sug:{caseUrl:c?c.url:"",stage,rowUrl:row,date},busy:false,err:"",done:"",notionDone:false,dtype:"4"};
    Object.assign(s,extraGuess(c,o,row,date));
    stepSet(s,c,o);
    SST.set(k,s);
  }
  return s;
}

const fromOwn=o=>/簽/.test(o.kind||"")||/__ORG__|本部/.test(o.from||"");


function guessPay(o){
  const t=[o.subject,o.purpose,o.gist,o.file].filter(Boolean).join(" "),sign=/簽/.test(o.kind||"");
  return !sign&&(fromOwn(o)||/匯款|匯入|撥付|撥款|撥入|付訖/.test(t))?"pay:2":"pay:1";
}
function stepChoices(c,d){
  if(isPayRow(d))return [1,2].map(n=>({kind:"pay",n,key:"pay:"+n,label:stepLabel("pay",n)}));
  const ch=chainOf(c.items,d).map(x=>chainInfo(x)),out=[{kind:"deliv",n:1}];
  ch.forEach(ci=>out.push({kind:ci.kind,n:ci.n}));
  const last=out[out.length-1];
  if(last.kind==="deliv")out.push({kind:"review",n:last.n});else out.push({kind:"deliv",n:last.n+1},{kind:"review",n:last.n+1});
  return out.map(x=>({...x,key:x.kind+":"+x.n,label:stepLabel(x.kind,x.n)}));
}
function guessStep(c,d,o){
  const ch=chainOf(c.items,d),undone=k=>ch.find(x=>{const ci=chainInfo(x);return ci.kind===k&&x.st!=="done"});
  const own=fromOwn(o)||[2,4].includes(kindOf(o.sugSub||""));
  if(own){const r=undone("review");if(r)return "review:"+chainInfo(r).n;const rs=ch.map(chainInfo).filter(ci=>ci.kind==="review");return "review:"+(rs.length?rs[rs.length-1].n:1)}
  if(!d.actual)return "deliv:1";
  const r=undone("deliv");return r?"deliv:"+chainInfo(r).n:"deliv:1";
}

function guessRes(o){
  const t=[o.purpose,o.gist,o.subject].filter(Boolean).join(" ");
  const fix=/修正|補正|補充|重新(檢送|提送)/.test(t)&&!/同意(收受|備查|驗收)|審查通過|准予(收受|備查)|無(修正)?意見/.test(t);
  const due=String(o.fill||"").split(/\\n+/).map(l=>toIso((l.split(/[｜|]/)[2]||"").trim())).find(Boolean)||"";
  const m=fix&&!due?t.match(/(\\d{3})\\s*年\\s*(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日[^，。；]*?前/):null;
  const due2=m?\`\${+m[1]+1911}-\${pad2(+m[2])}-\${pad2(+m[3])}\`:"";
  return {res:fix?"fix":"pass",due:due||due2||(fix?defaultDue():"")};
}
function stepSet(s,c,o){
  const it=findItem(c,s.rowUrl);
  if(c&&periodic(s.stage||"")&&isPayRow(it)){s.step=guessPay(o);s.res="";s.due="";return}
  if(!c||!isDelivRow(it,s.stage)){s.step="";return}
  s.step=guessStep(c,it,o);const g=guessRes(o);s.res=g.res;s.due=g.due;
}
const stepOfState=s=>{if(!s.step)return null;const [kind,n]=s.step.split(":");return {kind,n:+n,label:stepLabel(kind,+n)}};

const RF_TXT=/(退還|發還|返還|退回|歸還).{0,8}保固|保固.{0,12}(退還|發還|返還|退回|歸還)/;
function rfMatch(c,o){
  if(!c||fromOwn(o)||!RF_TXT.test([o.subject,o.purpose,o.sugSub,o.file,o.gist].join(" ")))return null;
  const it=c.items.find(x=>isRefund(x.name)&&x.st!=="chg");if(!it)return null;
  const st=c.stages.find(x=>x.items.includes(it));
  return st?{stage:st.name,row:it.url}:null;
}



function dateNote(o,fd,dd){
  if(!fd||!dd||fd===dd)return "";
  const gap=(Date.parse(fd)-Date.parse(dd))/864e5;
  if(gap<0||gap>30)return \`<div class="s-note">檔名日期 \${rocS(fd)} \${gap<0?"比":"和"}公文上的日期 \${rocS(dd)} \${gap<0?"還早":\`相差 \${Math.round(gap)} 天\`}，請確認日期。</div>\`;
  return "";
}
const isRfCard=s=>{const c=caseOf(s.caseUrl),it=findItem(c,s.rowUrl);return !!(it&&isRefund(it.name))};


const isExtraMeet=o=>/加開|臨時|額外/.test([o.file,o.fStage,o.purpose,o.subject,o.sugSub].join(" "));
const fParts=o=>String(o.fStage||"").split("/").map(x=>x.trim()).filter(Boolean);

function folderLevels(o){
  const p=fParts(o),out=[];
  for(let i=p.length;i>=1;i--){const last=p[i-1];if(/案件資料夾本身/.test(last)||/^\\d{1,2}[_\\-－]/.test(last))continue;out.push({path:p.slice(0,i).join("/"),name:last})}
  return out;
}
function evtByFolder(c,o){
  if(!c)return null;const f=fParts(o).join("/");let best=null,len=0;
  (c.events||[]).forEach(e=>e.folders.forEach(d=>{if((f===d||f.startsWith(d+"/"))&&d.length>len){best=e;len=d.length}}));
  return best;
}
const bareSeg=s=>String(s||"").replace(/^\\d{6,7}[-_\\s]{0,}/,"").trim();
const recLabel=o=>bareSeg(String(o.file||"").replace(/\\.[a-z0-9]+$/i,""))||String(o.purpose||o.subject||"公文").slice(0,30);
function guessType(o){const t=[o.file,o.fStage,o.purpose,o.subject,o.sugSub].join(" ");return /會議/.test(t)?"加開會議":/資安|資通安全/.test(t)?"資安事件":/異動|更換|替換|離職/.test(t)&&/人員|成員|團隊/.test(t)?"人員異動":"其他"}
function extraGuess(c,o,row,date){
  const lv=folderLevels(o),ev=evtByFolder(c,o),meet=isMeet(o)&&isExtraMeet(o);

  let def=lv[0]?lv[0].path:"";
  if(lv.length>1&&/^\\d{6,7}/.test(lv[0].name)&&/^\\d{6,7}/.test(lv[1].name))def=lv[1].path;
  const name=meet&&date?\`\${+date.slice(5,7)}月加開工作會議\`:(def?bareSeg(def.split("/").pop()):"")||String(o.subject||o.purpose||"").slice(0,24);
  const base={evt:ev?ev.url:"new",ename:name,etype:guessType(o),etypeNew:"",eclose:false,efolder:ev?"":def,elink:meet?"專案工作會議":"",edue:""};
  if(ev)return {...base,mode:"x",xwhy:\`公文所在的資料夾已登記給「\${ev.name}」，所以帶入這個事件。\`};
  if(meet)return {...base,mode:"x",xwhy:"判讀為加開的會議，不佔契約原定的會議次數，建議記在契約外事項。"};
  if(c&&!row)return {...base,mode:"x",xwhy:"契約基準裡對不到對應的小項，建議記在契約外事項；如果其實是契約內的項目，把「歸屬」改回契約階段。"};
  return {...base,mode:"c",xwhy:""};
}
function extraCardHtml(o,s,k,head,ai,more){
  const c=caseOf(s.caseUrl),evs=c?c.events||[]:[],ev=evs.find(e=>e.url===s.evt),dis=s.busy?" disabled":"";
  const sel=(f,body,off)=>\`<select data-f="\${f}"\${off||s.busy?" disabled":""}>\${body}</select>\`;
  const modeSel=sel("mode",opt("c","契約階段",false)+opt("x","契約外事項",true));
  const caseSel=sel("caseUrl",opt("","選擇案件",!c)+CASES.map(x=>opt(x.url,\`\${x.name}\${x.no?"｜"+x.no:""}\`,x.url===s.caseUrl)).join(""));
  const evSel=sel("evt",evs.map(e=>opt(e.url,\`\${e.name}（\${e.type}\${e.start?"，"+rocS(e.start)+" 起":""}\${e.open?"":"，已結案"}）\`,e.url===s.evt)).join("")+opt("new","＋ 新增事件",!ev),!c);
  const types=[...new Set([...EVT_TYPES,...EVENTS.map(e=>e.type)])];
  const links=c?[...c.stages.map(x=>x.name),...(meetRows(c).length&&!c.stages.some(x=>x.name==="專案工作會議")?["專案工作會議"]:[])]:[];
  const lv=folderLevels(o),known=ev&&evtByFolder(c,o)===ev;
  let x="";
  if(!ev)x+=\`<div class="s-fields"><label>事件名稱<input type="text" data-f="ename" value="\${esc(s.ename)}" placeholder="團隊成員異動"\${dis}></label><label>類型\${sel("etype",types.map(t=>opt(t,t,t===s.etype)).join("")+opt("+","＋ 新增類型",s.etype==="+"))}</label>\${s.etype==="+"?\`<label>新類型名稱<input type="text" data-f="etypeNew" value="\${esc(s.etypeNew)}" placeholder="契約爭議"\${dis}></label>\`:""}<label>關聯階段（選填）\${sel("elink",opt("","不關聯",!s.elink)+links.map(n=>opt(n,n,n===s.elink)).join(""))}</label></div>\`;
  x+=\`<div class="s-fields"><label>下一步期限（選填）<input type="date" data-f="edue" value="\${esc(s.edue)}"\${dis}></label>\${lv.length&&!known?\`<label>記住資料夾\${sel("efolder",opt("","不記住",!s.efolder)+lv.map(l=>opt(l.path,\`「\${l.name}」之後都歸這個事件\`,l.path===s.efolder)).join(""))}</label>\`:""}</div>\`;
  x+=\`<label class="check"><input type="checkbox" data-f="eclose"\${s.eclose?" checked":""}\${dis}><span>這份公文讓事件結案</span></label>\`;
  const notes=[];

  if(s.xwhy&&c&&!s.evt.startsWith("http")&&!isMeet(o))notes.push(\`<div class="s-note">契約基準對不到這份公文的小項；如果其實是契約內的項目，把「歸屬」改回契約階段。</div>\`);
  if(!c)notes.push(\`<div class="s-note">對不到案件：資料夾「\${esc(o.fCase||"（空白）")}」、內文案號「\${esc(o.cNo||"（空白）")}」，請選擇案件。</div>\`);
  if(ev&&!ev.open)notes.push(\`<div class="s-note">「\${esc(ev.name)}」已結案，寫入後會重新開啟（除非勾選結案）。</div>\`);
  const fd=toIso(o.fDate)||toIso((o.file.match(/^\\d{6,7}/)||[""])[0]),dd=toIso(o.docDate);
  if(!isMeet(o)){const dn=dateNote(o,fd,dd);if(dn)notes.push(dn)}
  return \`<div class="scard\${c?"":" nomatch"}" data-key="\${esc(k)}">\${head}\${ai}\${more}
    <div class="s-fields"><label>歸屬\${modeSel}</label><label>案號\${caseSel}</label><label>事件\${evSel}</label><label>\${isMeet(o)?"開會日期":"日期"}<input type="date" data-f="date" value="\${esc(s.date)}"\${dis}></label></div>
    <div class="s-x">\${x}</div>\${notes.join("")}
    <div class="btns"><button class="btn sm" type="button" data-act="xwrite"\${dis}>寫入契約外事項</button><button class="btn sm ghost" type="button" data-act="ignore"\${dis}>忽略</button></div>
    \${s.busy?\`<div class="s-note dim">\${esc(s.busy)}</div>\`:""}\${s.err?\`<div class="s-err">\${esc(s.err)}</div>\`:""}</div>\`;
}
async function commitExtra(k){
  const o=rowOf(k),s=SST.get(k);if(!o||!s||s.busy)return;
  const fail=m=>{s.err=m;renderCard(k)};
  if(!mcp)return fail("這個檢視讀不到 試算表 與 Google 試算表，請重新整理頁面。");
  const c=caseOf(s.caseUrl),ev=c&&(c.events||[]).find(e=>e.url===s.evt);
  if(!c)return fail("先選好案號。");
  if(!s.date)return fail("請填日期。");
  const name=ev?ev.name:s.ename.trim(),type=ev?ev.type:(s.etype==="+"?s.etypeNew.trim():s.etype);
  if(!name)return fail("請填事件名稱。");
  if(!type)return fail("請填新類型名稱。");
  if(!ev&&(c.events||[]).some(e=>e.name===name))return fail(\`這個案件已經有「\${name}」，請在「事件」選它，或換一個名稱。\`);
  const line=\`\${s.date}｜\${recLabel(o)}｜\${o.file||""}\`,dt=(key,v)=>({[\`date:\${key}:start\`]:v,[\`date:\${key}:is_datetime\`]:0});
  s.err="";s.busy="寫入 試算表 契約外事項…";renderCard(k);
  let phase="notion";
  try{
    if(!s.notionDone){
      if(ev){
        const p={"紀錄":ev.log?ev.log+"\\n"+line:line,"狀態":s.eclose?"已結案":"進行中"};
        if(s.edue)Object.assign(p,dt("期限",s.edue));
        if(s.efolder&&!ev.folders.includes(s.efolder))p["資料夾"]=[...ev.folders,s.efolder].join("\\n");
        await notionUpdate(ev.url,p);s.evtUrl=ev.url;
      }else{
        const p={"事件":name,"類型":type,"狀態":s.eclose?"已結案":"進行中","所屬案件":[c.url],"紀錄":line,...dt("起始日",s.date),...(s.edue?dt("期限",s.edue):{})};
        if(s.elink)p["關聯階段"]=s.elink;
        if(s.efolder)p["資料夾"]=s.efolder;
        const r=await notionCreate(DS_EVT_ID,p);
        s.evtUrl=notionUrlIn(r);
      }
      s.notionDone=true;
    }
    phase="sheet";s.busy="寫回試算表…";renderCard(k);
    await writeBack(o,{status:"已寫入契約外事項",okCase:c.no||c.name,okStage:"契約外事項",okSub:name,okDate:s.date,link:s.evtUrl||"",doneAt:nowStr()});
    o.status="已寫入契約外事項";s.busy="";
    s.done=\`已記入 \${c.name} 契約外事項「\${name}」\${rocS(s.date)}\${s.eclose?"，事件已結案":""}。\`;
    open.add(c.url);open.add(c.url+"|契約外事項");saveOpen();
    toast(s.done);renderSync();load(true);
  }catch(e){
    s.busy="";
    s.err=!(e&&e.code)?((e&&e.message)||"發生錯誤"):phase==="notion"?errText(e):sheetErrText(e);
    if(phase==="sheet")s.err+=" 試算表 已經更新，再按一次只會重寫試算表。";
    renderCard(k);
  }
}
const FIN='<button class="btn sm ghost" type="button" data-act="finish">完成，收起這張</button>';

function cardHtml(o){
  const k=skey(o),s=stOf(o),c0=s&&caseOf(s.caseUrl);
  const path=[o.fCase,fixStage(o,c0)].filter(Boolean).map(esc).join(" / ");
  const head=\`<div class="s-head"><span class="num">\${esc(o.time)}</span><span class="s-path">\${path?path+" / ":""}<b>\${esc(o.file||"（沒有檔名）")}</b></span>\${o.kind?\`<span class="tag">\${esc(o.kind)}</span>\`:""}</div>\`;
  const ai=o.purpose?\`<div class="s-ai"><span class="s-lab">AI 判讀</span><span>\${esc(o.purpose)}</span></div>\`:"";
  const facts=[["主旨",o.subject],["來文機關",o.from],["發文字號",o.docNo],["機關文號",o.agNo],["發文日",o.docDate],["案名（內文）",o.cName],["案號（內文）",o.cNo],["內容重點",o.gist]].filter(x=>x[1]);
  const more=facts.length?\`<details class="s-more"><summary>展開重點</summary><dl>\${facts.map(([a,b])=>\`<dt>\${a}</dt><dd>\${esc(b)}</dd>\`).join("")}</dl></details>\`:"";
  if(!s)return \`<div class="scard" data-key="\${esc(k)}">\${head}\${ai}\${more}<div class="s-note dim">\${notionErr?esc(notionErr):"正在讀取 試算表的案件資料…"}</div></div>\`;
  if(s.done){
    const bz=s.busy?\`<div class="s-note dim">\${esc(s.busy)}</div>\`:"";

    const re=!s.ignored&&draftable(o,s)?\`<div class="btns"><button class="btn sm" type="button" data-act="engopen">擬稿</button>\${FIN}</div>\${respSel(findItem(caseOf(s.caseUrl),s.rowUrl),s,"")}\`:SHOWN.has(k)?\`<div class="btns">\${FIN}</div>\`:"";
    return \`<div class="scard" data-key="\${esc(k)}">\${head}<div class="s-done\${s.ignored?" ign":""}">\${esc(s.done)}</div>\${re}\${bz}\${s.err?\`<div class="s-err">\${esc(s.err)}</div>\`:""}</div>\`;
  }
  if(s.mode==="x")return extraCardHtml(o,s,k,head,ai,more);
  const modeSel=\`<select data-f="mode"\${s.busy?" disabled":""}>\${opt("c","契約階段",true)}\${opt("x","契約外事項",false)}</select>\`;
  const c=caseOf(s.caseUrl),it=findItem(c,s.rowUrl);
  const opts=subOpts(c,s.stage),label=it?subLabel(it,s.stage):"";
  const ed=f=>s[f]!==s.sug[f]?' class="ed"':"";
  const canDraft=draftable(o,s),dis=s.busy?" disabled":"";

  const rfc=canDraft&&isRfCard(s);
  const caseSel=\`<select data-f="caseUrl"\${s.busy?" disabled":""}>\${opt("","選擇案件",!c)}\${CASES.map(x=>opt(x.url,\`\${x.name}\${x.no?"｜"+x.no:""}\`,x.url===s.caseUrl)).join("")}</select>\`;
  const stSel=\`<select data-f="stage"\${!c||s.busy?" disabled":""}>\${opt("",c?"選擇階段":"先選案件",!s.stage)}\${c?c.stages.map(x=>opt(x.name,x.name,x.name===s.stage)).join(""):""}</select>\`;
  const subSel=\`<select data-f="rowUrl"\${!opts.length||s.busy?" disabled":""}>\${opt("",s.stage?"選擇小項":"先選階段",!s.rowUrl)}\${opts.map(x=>opt(x.it.url,optText(x,s.stage),x.it.url===s.rowUrl)).join("")}</select>\`;
  const dateIn=\`<input type="date" data-f="date" value="\${esc(s.date)}"\${s.busy?" disabled":""}>\`;
  const SP=it&&s.step?stepOfState(s):null;
  const stepF=SP?\`<label>步驟<select data-f="step"\${s.busy?" disabled":""}>\${stepChoices(c,it).map(x=>opt(x.key,x.label,x.key===s.step)).join("")}</select></label>\${SP.kind==="review"?\`<label>審查結果（AI 建議，請確認）<select data-f="res"\${s.busy?" disabled":""}>\${opt("pass","通過",s.res!=="fix")}\${opt("fix","要修正",s.res==="fix")}</select></label>\${s.res==="fix"?\`<label>修正成果期限<input type="date" data-f="due" value="\${esc(s.due||"")}"\${s.busy?" disabled":""}></label>\`:""}\`:""}\`:"";
  const notes=[];
  if(!s.sug.caseUrl)notes.push(\`<div class="s-note">對不到案件：資料夾「\${esc(o.fCase||"（空白）")}」、內文案號「\${esc(o.cNo||"（空白）")}」，請選擇案件。</div>\`);
  const fd=toIso(o.fDate)||toIso((o.file.match(/^\\d{6,7}/)||[""])[0]),dd=toIso(o.docDate);
  if(bondMiss(o))notes.push(\`<div class="s-note">AI 判為無關，但它放在「\${esc(it?it.name:"保證金")}」的資料夾、這一項還沒記日期，請確認是不是繳納的收據或證明，以及繳納日期。</div>\`);
  if(routineMiss(o))notes.push(\`<div class="s-note">AI 判為無關，但它放在「\${esc(it?it.name:"定期工作")}」的資料夾、這次還沒記日期，請確認是不是這次的交付\${s.date?"":"，並填廠商寄送日期"}。</div>\`);
  if(isMeet(o)){
    if(!toIso(o.needDate))notes.push(\`<div class="s-note">AI 沒有讀出開會日期，目前帶入的是檔名日期，請改成開會日期。</div>\`);
    const mm=it&&/工作會議/.test(it.name)?meetMonth(it):"";
    if(mm&&s.date&&s.date.slice(0,7)!==mm)notes.push(\`<div class="s-note">契約基準把這次會議排在 \${+mm.slice(0,4)-1911}年\${+mm.slice(5,7)}月，開會日期是 \${rocS(s.date)}，請確認是不是這一次。</div>\`);
    if(!s.sug.rowUrl&&s.sug.caseUrl)notes.push(\`<div class="s-note">對不到是第幾次工作會議（AI 判讀「\${esc(o.sugSub||"空白")}」），請選擇階段與小項。</div>\`);
  }
  else{const dn=dateNote(o,fd,dd);if(dn)notes.push(dn)}
  if(!isMeet(o)&&it){const fm=matchFolder(c,o),ai=String(o.sugSub||"").replace(/^\\s*第\\s*\\d+\\s*期\\s*[：:]?/,"").trim();

    const sameFam=SP&&(SP.kind==="pay"?/付款|撥款|匯款/.test(ai):/繳交|審查/.test(ai)&&!/保證金|付款/.test(ai));
    if(fm&&fm.row===s.rowUrl&&ai&&ai!=="略過"&&ai!==label&&!sameFam)notes.push(\`<div class="s-note">AI 讀內文判斷是「\${esc(o.sugSub)}」，和小項不同，請確認。</div>\`)}
  if(it&&it.actual&&it.actual!==s.date&&(!SP||SP.n===1&&(SP.kind==="deliv"||SP.kind==="pay")))notes.push(\`<div class="s-note">這一列已有實際日期 \${rocS(it.actual)}，寫入會改成 \${s.date?rocS(s.date):"新的日期"}。</div>\`);
  if(it&&it.kind==="期"&&s.date&&s.date>it.date&&(!SP||SP.n===1&&(SP.kind==="deliv"||SP.kind==="pay")))notes.push(\`<div class="s-note">比期限 \${rocS(it.date)} 晚（逾期）。</div>\`);

  const dupFix=f=>SP&&SP.kind==="review"&&s.res==="fix"&&/二次繳交|修正|\\d+\\s*次\\s*(成果)?繳交/.test(f.subTxt||"");
  const fv=s.fills.filter(f=>f.it&&f.it.kind!=="期"),fx=s.fills.filter(f=>!f.it&&!dupFix(f));
  const fills=fv.length||fx.length?\`<div class="s-fill"><b>補足期限</b>\${fx.length?\`<div class="s-note">公文寫到的期限對不到契約基準，請自己補：\${fx.map(f=>esc(f.raw)).join("；")}</div>\`:""}\${s.fills.map((f,i)=>{
    if(!f.it||f.it.kind==="期")return "";
    const name=\`\${f.stage}：\${subLabel(f.it,f.stage)}\`;
    return \`<label><input type="checkbox" data-fill="\${i}"\${f.on?" checked":""}\${s.busy?" disabled":""}><span>\${esc(name)} 期限 <input type="date" data-filldate="\${i}" value="\${esc(f.date)}"\${s.busy?" disabled":""}>\${f.quote?\`<small>\${esc(f.quote)}</small>\`:""}</span></label>\`;}).join("")}</div>\`:"";
  return \`<div class="scard\${s.sug.caseUrl?"":" nomatch"}" data-key="\${esc(k)}">\${head}\${ai}\${more}
    <div class="s-fields"><label>歸屬\${modeSel}</label><label\${ed("caseUrl")}>案號\${caseSel}</label><label\${ed("stage")}>階段\${stSel}</label><label\${ed("rowUrl")}>小項\${subSel}</label>\${stepF}<label\${ed("date")}>\${SP?stepDateLab(SP):label?(isRefund(it.name)?"收文日":dateLabel(label)):"日期"}\${dateIn}</label></div>
    \${notes.join("")}\${fills}
    \${canDraft?respSel(it,s,dis):""}
    <div class="btns">\${canDraft?\`<button class="btn sm" type="button" data-act="draft"\${dis}>寫入資料並擬稿</button><button class="btn sm ghost" type="button" data-act="write"\${dis}>只寫入資料</button><button class="btn sm ghost" type="button" data-act="draftonly"\${dis}>只擬稿（不寫入）</button>\`:\`<button class="btn sm" type="button" data-act="write"\${dis}>寫入資料</button>\${fromOwn(o)&&o.id?\`<button class="btn sm ghost" type="button" data-act="writeex"\${dis}>寫入資料並存成例稿</button>\`:""}\`}<button class="btn sm ghost" type="button" data-act="ignore"\${dis}>忽略</button></div>
    \${rfc?\`<div class="s-note dim">退還辦完後，到案件頁點「保固：退還保固保證金」寫回完成日期。</div>\`:""}
    \${s.busy?\`<div class="s-note dim">\${esc(s.busy)}</div>\`:""}\${s.err?\`<div class="s-err">\${esc(s.err)}</div>\`:""}</div>\`;
}
function renderSync(){
  const list=$("sync-list");if(!list)return;
  const todo=SROWS.filter(isTodo).sort((a,b)=>String(a.time).localeCompare(String(b.time)));
  const tp_=tplPend(),n=todo.filter(o=>{const s=SST.get(skey(o));return !(s&&s.done)}).length+tp_.length;
  const b=$("sync-count");b.textContent=n;b.hidden=!n;b.classList.toggle("red",tp_.length>0);
  const t=syncAt?tp(new Date(syncAt)):null;
  $("sync-sub").textContent=sheetErr&&!sheetReady?"讀取失敗":\`\${tp_.length?\`例稿異動 \${tp_.length} 筆，\`:""}\${n-tp_.length?\`\${n-tp_.length} 筆待確認\`:"沒有待確認的公文"}\${t?\`｜讀取時間 \${t.hour}:\${t.minute}\`:""}\`;

  const doneShown=todo.some(o=>{const s=SST.get(skey(o));return s&&s.done});
  $("view-sync").hidden=view!=="home"||!(n>0||doneShown||!!sheetErr);
  $("sync-toggle").setAttribute("aria-expanded",syncOpen);$("sync-body").hidden=!syncOpen;
  if(!sheetReady){list.innerHTML=\`<div class="state\${sheetErr?" err":""}">\${esc(sheetErr||"正在讀取工作橋接表「履約紀錄專用」…")}</div>\`;return}
  const active=document.activeElement&&list.contains(document.activeElement)?document.activeElement:null;
  if(active&&active.closest("[data-key]")&&(active.tagName==="SELECT"||active.tagName==="INPUT"||active.tagName==="TEXTAREA"))return;
  list.innerHTML=(sheetErr?\`<div class="state err">\${esc(sheetErr)}（下面是上次讀到的資料）</div>\`:"")+tp_.map(tplCardHtml).join("")+(todo.length?todo.map(cardHtml).join(""):tp_.length?"":'<div class="state">目前沒有待確認的公文。公務帳號的流程寫進新的一列，這裡就會出現。</div>');
  tplDiffAll();
}
function renderCard(k){
  const o=rowOf(k),el=[...document.querySelectorAll("#sync-list [data-key]")].find(x=>x.dataset.key===k);
  if(!o||!el){renderSync();return}
  const t=document.createElement("div");t.innerHTML=cardHtml(o);el.replaceWith(t.firstElementChild);
  const tn=tplPend().length,dn=SROWS.filter(isTodo).filter(x=>{const s=SST.get(skey(x));return !(s&&s.done)}).length,n=dn+tn;
  const b=$("sync-count");b.textContent=n;b.hidden=!n;b.classList.toggle("red",tn>0);
  const sub=$("sync-sub");sub.textContent=sub.textContent.replace(/(\\d+ 筆待確認|沒有待確認的公文)/,dn?\`\${dn} 筆待確認\`:"沒有待確認的公文");
}
$("sync-list").addEventListener("change",e=>{
  const card=e.target.closest("[data-key]");if(!card)return;
  const k=card.dataset.key,o=rowOf(k),s=SST.get(k);if(!o||!s)return;
  const f=e.target.dataset.f;
  if(f==="caseUrl"){s.caseUrl=e.target.value;const c=caseOf(s.caseUrl),m=autoMatch(c,o,s.date);s.stage=m.stage;s.rowUrl=m.row;s.fills=parseFills(o,c);const g=extraGuess(c,o,m.row,s.date);if(s.sug.caseUrl||!c)g.mode=s.mode;Object.assign(s,g)}
  else if(["mode","evt","ename","etype","etypeNew","efolder","elink","edue"].includes(f))s[f]=e.target.value;
  else if(f==="eclose")s.eclose=e.target.checked;
  else if(f==="stage"){s.stage=e.target.value;const c=caseOf(s.caseUrl),m=autoMatch(c,o,s.date);s.rowUrl=m.stage===s.stage&&m.row?m.row:matchSub(c,s.stage,o.sugSub)}
  else if(f==="rowUrl")s.rowUrl=e.target.value;
  else if(f==="date")s.date=e.target.value;
  else if(f==="step"||f==="res"||f==="due")s[f]=e.target.value;
  else if(f==="dtype")s.dtype=e.target.value;
  else if(e.target.dataset.fill!==undefined)s.fills[+e.target.dataset.fill].on=e.target.checked;
  else if(e.target.dataset.filldate!==undefined)s.fills[+e.target.dataset.filldate].date=e.target.value;
  else return;
  if(f==="caseUrl"||f==="stage"||f==="rowUrl")stepSet(s,caseOf(s.caseUrl),o);
  s.err="";e.target.blur();renderCard(k);
});
$("sync-list").addEventListener("click",e=>{
  const ta=e.target.closest("[data-tack]");if(ta){tplAck(ta.dataset.tack,ta);return}
  const b=e.target.closest("[data-act]");if(!b)return;
  const k=b.closest("[data-key]").dataset.key;
  const act=b.dataset.act;

  if(act==="draftonly"){const o=rowOf(k),s=SST.get(k),c=s&&caseOf(s.caseUrl),it=c&&findItem(c,s.rowUrl);if(!c||!s.stage||!it){s.err="先選好案號、階段和小項。";renderCard(k);return}engOpen({kind:"respond",c,it,stage:s.stage,o,date:s.date,intent:respIntent(it,s),step:s.step?stepCtx(c,{d:it,...stepOfState(s)}):""});return}
  if(act==="engopen"){const o=rowOf(k),s=SST.get(k),c=s&&caseOf(s.caseUrl),it=c&&findItem(c,s.rowUrl);if(o&&c&&it)engOpen({kind:"respond",c,it,stage:s.stage,o,date:s.date,intent:respIntent(it,s),step:s.step?stepCtx(c,{d:it,...stepOfState(s)}):""});return}
  if(act==="finish"){SHOWN.delete(k);renderSync();return}
  if(act==="xwrite"){commitExtra(k);return}
  commit(k,act);
});
$("sync-refresh").addEventListener("click",()=>{syncLoad();attLoad();if(mcp)load(true)});
$("sync-toggle").addEventListener("click",e=>{if(e.target.closest("#sync-refresh"))return;syncOpen=!syncOpen;renderSync()});
$("sync-toggle").addEventListener("keydown",e=>{if(e.target===e.currentTarget&&(e.key==="Enter"||e.key===" ")){e.preventDefault();syncOpen=!syncOpen;renderSync()}});


async function writeBack(o,vals){
  const s=await getSheet();SHEAD=s.head;
  const cur=s.rows.find(x=>o.id?x.id===o.id:(x._row===o._row&&x.file===o.file));
  if(!cur)throw new Error("試算表裡找不到這份公文（檔案ID："+(o.id||"空白")+"），沒有寫回處理結果。");
  const cells=Object.entries(vals).map(([k,v])=>[SHEAD.indexOf(COL[k]),v]).filter(([j])=>j>=0).sort((a,b)=>a[0]-b[0]);
  const runs=[];cells.forEach(([j,v])=>{const r=runs[runs.length-1];if(r&&r.end===j-1){r.end=j;r.vals.push(v)}else runs.push({start:j,end:j,vals:[v]})});
  for(const r of runs)await sheetWrite(\`\${TAB}!\${colL(r.start)}\${cur._row}:\${colL(r.end)}\${cur._row}\`,[r.vals]);
}
async function commit(k,act){
  const o=rowOf(k),s=SST.get(k);if(!o||!s||s.busy)return;
  if(!mcp){s.err="這個檢視讀不到 試算表 與 Google 試算表，請重新整理頁面。";renderCard(k);return}
  const c=caseOf(s.caseUrl),it=findItem(c,s.rowUrl);
  if(act!=="ignore"){
    if(!c||!s.stage||!it){s.err="先選好案號、階段和小項。";renderCard(k);return}
    if(!s.date){s.err="請填日期。";renderCard(k);return}
    if(s.step&&s.res==="fix"&&stepOfState(s).kind==="review"&&!s.due){s.err="要修正時請填修正成果期限。";renderCard(k);return}
    if(act==="draft"&&!sample){s.err="這個檢視不能使用 國網 AI 擬稿，請改按「只寫入資料」，或重新整理頁面。";renderCard(k);return}
  }
  const label=it?subLabel(it,s.stage):"",md=\`\${+T.month}/\${+T.day}\`,src=o.file||o.subject||"公文";

  const rf=!!(it&&isRefund(it.name));
  s.err="";s.busy="寫入中…";renderCard(k);
  let phase="notion";
  try{
    if(act!=="ignore"&&!s.notionDone){
      s.busy="更新 試算表 契約基準…";renderCard(k);
      const SP=stepOfState(s);
      if(SP&&!rf)s.stepMsg=await applyStep(c,it,SP.kind,SP.n,s.date,{res:SP.kind==="review"?s.res:"",due:s.due,src:\`進度對帳（依〈\${src}〉）\`});
      else if(rf)await notionUpdate(it.url,{"狀態":it.st==="done"?"已完成":"進行中","備註":appendMemo(it.memo,\`\${md} 進度對帳：廠商申請退還保固保證金（收文 \${rocS(s.date)}），依〈\${src}〉\`)});
      else s.rowLink=await rowSave(c,it,{...dateProp("實際日期",s.date),"狀態":"已完成","備註":appendMemo(it.memo,\`\${md} 進度對帳：\${dateLabel(label)} \${rocS(s.date)}，依〈\${src}〉\`)});
      for(const f of s.fills.filter(f=>f.on&&f.it&&f.date&&f.it.kind!=="期")){
        await notionUpdate(f.it.url,{...dateProp("期限",f.date),"備註":appendMemo(f.it.memo,\`\${md} 進度對帳：依〈\${src}〉補期限 \${rocS(f.date)}\`)});
      }
      s.notionDone=true;
    }
    phase="sheet";s.busy="寫回試算表…";renderCard(k);
    const status=act==="ignore"?"已忽略":act==="draft"?"已寫入並擬稿":"已寫入";
    await writeBack(o,act==="ignore"?{status,doneAt:nowStr()}:{status,okCase:c.no||c.name,okStage:s.stage,okSub:s.step?\`\${label}｜\${stepOfState(s).label}\`:label,okDate:s.date,link:it._virt?(s.rowLink||""):it.url,doneAt:nowStr()});
    o.status=status;s.busy="";
    if(act==="ignore"){s.done="已忽略，不寫入 試算表。";s.ignored=true}
    else{
      const filled=s.fills.filter(f=>f.on&&f.it&&f.date&&f.it.kind!=="期");
      s.done=s.stepMsg?\`\${s.stepMsg}\${filled.length?\`；補上期限 \${filled.map(f=>\`\${f.stage}：\${subLabel(f.it,f.stage)} \${rocS(f.date)}\`).join("、")}\`:""}。\`:rf?\`已記下 \${c.name}「\${label}」廠商申請（收文 \${rocS(s.date)}），狀態改為進行中；退還完成後到案件頁點這一項寫回日期。\`:\`已寫入 \${c.name}「\${s.stage}：\${label}」\${dateLabel(label)} \${rocS(s.date)}，狀態改為已完成\${filled.length?\`；補上期限 \${filled.map(f=>\`\${f.stage}：\${subLabel(f.it,f.stage)} \${rocS(f.date)}\`).join("、")}\`:""}。\`;
    }


    if(act==="draft"){SHOWN.add(k);renderCard(k);engOpen({kind:"respond",c,it,stage:s.stage,o,date:s.date,intent:respIntent(it,s),step:s.step?stepCtx(c,{d:it,...stepOfState(s)}):""})}
    else if(act==="writeex"){let m;try{m=await exRequest(o,c,it,s.stage,{label,step:s.step&&s.step!=="pay:1"?stepOfState(s).label:""})}catch(x){m="存成例稿沒有送出："+(x&&x.code?sheetErrText(x):((x&&x.message)||"寫入失敗"))}toast(s.done+" "+m);renderSync()}
    else{toast(s.done);renderSync()}
    if(act!=="ignore")load(true);
  }catch(e){
    s.busy="";
    s.err=!(e&&e.code)?((e&&e.message)||"發生錯誤"):phase==="notion"?errText(e):sheetErrText(e);
    if(phase==="sheet")s.err+=" 試算表 已經更新，再按一次只會重寫試算表。";
    renderCard(k);
  }
}

setInterval(()=>{if(!document.hidden&&!SROWS.some(o=>{const s=SST.get(skey(o));return s&&s.busy}))syncLoad()},180000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&syncAt&&Date.now()-syncAt>60000)syncLoad()});



const TPL_TAB="例稿";
const TCOL={key:"例稿鍵",path:"階段路徑",file:"檔名",id:"檔案ID",up:"上傳時間",found:"偵測時間",status:"狀態",parse:"解析",base:"基準",skel:"骨架",kind:"文別",use:"用途",att:"附件",note:"注意事項",text:"例稿全文",memo:"備註",ack:"知悉",ackAt:"知悉時間"};
let TROWS=[];
const TDIFF=new Map(), TACKED=new Set();
let tDiffing=false;
const tvk=r=>r.id+"|"+r.up;
async function getTpl(){
  const t=sheetObjects(await sheetValues(\`\${TPL_TAB}!A1:U\`),TCOL);
  return t.head.indexOf(TCOL.key)<0?null:t.rows.filter(o=>o.key&&o.id);
}

const tplPend=()=>TROWS.filter(r=>!r.ack&&((r.status==="現行"&&r.base!=="是")||r.status==="已撤下")&&!TACKED.has(tvk(r)));
const tplPrev=r=>TROWS.filter(x=>x.key===r.key&&x._i<r._i).pop()||null;
const tplBody=r=>r.skel||r.text;
function tplCardHtml(r){
  const prev=tplPrev(r),k=tvk(r),gone=r.status==="已撤下";
  const what=gone?"採購單位已撤下這份例稿":prev?"採購單位例稿有新版":"這個階段新增了例稿";
  const head=\`<div class="s-head"><span class="t-lab">例稿異動</span><span class="s-path">\${esc(r.path)} / <b>\${esc(r.file)}</b></span>\${r.kind?\`<span class="tag">\${esc(r.kind)}</span>\`:""}<span class="num">\${gone?\`發現 \${esc(r.found)}\`:\`上傳 \${esc(r.up.slice(0,16))}\`}</span></div>\`;
  let diff;
  if(gone)diff=\`<div class="t-diff">之後擬稿這個階段時不再套用例稿，改以過去的奉核簽為參考。\${r.memo?\`\\n\${esc(r.memo)}\`:""}</div>\`;
  else if(!prev)diff=\`<div class="t-diff">這個階段以前沒有例稿，之後擬稿的段落結構照這份例稿。\${r.use?\`\\n用途：\${esc(r.use)}\`:""}</div>\`;
  else{
    const d=TDIFF.get(k);
    diff=d&&d.text?\`<div class="t-diff">\${esc(d.text)}</div>\`:d&&d.err?\`<div class="t-diff dim">\${esc(d.err)}</div>\`
      :!(tplBody(r)&&tplBody(prev))?\`<div class="t-diff dim">例稿還在解析中，完成後這裡會列出和舊版的差異。新版已經生效。</div>\`
      :\`<div class="t-diff dim">國網 AI 正在比對新舊版的差異…</div>\`;
  }
  const facts=[["用途",r.use],["新版骨架",r.skel],["附件",r.att],["注意事項",r.note]].filter(x=>x[1]);
  if(!r.skel&&r.text)facts.push(["例稿全文",r.text.length>3000?r.text.slice(0,3000)+"…":r.text]);
  if(prev&&prev.skel)facts.push(["舊版骨架",prev.skel]);
  const more=!gone&&facts.length?\`<details class="s-more"><summary>展開例稿內容</summary><dl>\${facts.map(([a,b])=>\`<dt>\${a}</dt><dd>\${esc(b)}</dd>\`).join("")}</dl></details>\`:"";
  return \`<div class="scard tcard" data-tkey="\${esc(k)}">\${head}<div class="t-what">\${what}</div>\${diff}\${more}
    <div class="s-note dim">\${gone?"撤下":"新版"}已經生效\${gone?"":"，之後擬稿照新例稿"}。</div>
    <div class="btns"><button class="btn sm red" type="button" data-tack="\${esc(k)}">知道了</button></div></div>\`;
}

async function tplDiffAll(){
  if(tDiffing||!sample)return;
  const jobs=tplPend().filter(r=>r.status==="現行"&&!TDIFF.has(tvk(r))).map(r=>[r,tplPrev(r)]).filter(([r,p])=>p&&tplBody(r)&&tplBody(p));
  if(!jobs.length)return;
  tDiffing=true;
  try{
    for(const [r,p] of jobs){
      const k=tvk(r),lk="lvyue-tdiff:"+k;
      let cached=null;try{cached=localStorage.getItem(lk)}catch(e){}
      if(cached){TDIFF.set(k,{text:cached});tplRefresh(k);continue}
      const both=r.skel&&p.skel,a=both?p.skel:p.text,b=both?r.skel:r.text;
      const prompt=\`以下是採購單位同一份公文例稿的舊版與新版\${both?"段落骨架（每段要寫的主題）":"全文"}。請用條列寫出新版和舊版在「段落與每段要交代的事」上的差異：新增了哪些段落或要交代的事、刪除了哪些、哪些段落的要求改了。每點一行，以「新增：」「刪除：」「修改：」開頭，只寫差異，不要重述沒變的部分，不要用 Markdown 符號。沒有實質差異就只寫「沒有實質差異（只有文字或格式調整）」。\\n\\n==== 舊版 ====\\n\${a.slice(0,20000)}\\n\\n==== 新版 ====\\n\${b.slice(0,20000)}\`;
      try{const {text}=await sample(prompt);const t=String(text||"").trim();TDIFF.set(k,{text:t});try{localStorage.setItem(lk,t)}catch(e){}}
      catch(e){TDIFF.set(k,{err:"沒能比對差異（"+sampleErr(e).replace(/[。，].*$/,"")+"），可以展開例稿內容自己看新舊骨架。"})}
      tplRefresh(k);
    }
  }finally{tDiffing=false}
}
function tplRefresh(k){
  const el=[...document.querySelectorAll("#sync-list [data-tkey]")].find(x=>x.dataset.tkey===k),r=TROWS.find(x=>tvk(x)===k);
  if(!el||!r)return;const t=document.createElement("div");t.innerHTML=tplCardHtml(r);el.replaceWith(t.firstElementChild);
}
async function tplAck(k,btn){
  const r=TROWS.find(x=>tvk(x)===k);if(!r)return;
  if(!mcp){toast("這個檢視讀不到 Google 試算表，請重新整理頁面。");return}
  btn.disabled=true;btn.textContent="寫入中…";
  try{

    const v=await sheetValues(\`\${TPL_TAB}!A1:U\`),h=sheetHead(v),iId=h.indexOf(TCOL.id),iUp=h.indexOf(TCOL.up),iAck=h.indexOf(TCOL.ack),iAt=h.indexOf(TCOL.ackAt);
    if(iId<0||iUp<0||iAck<0||iAt<0)throw new Error("「例稿」分頁的欄名被改掉了，沒有寫回。");
    const row=v.findIndex((x,i)=>i>0&&String(x[iId]??"").trim()===r.id&&String(x[iUp]??"").trim()===r.up);
    if(row<0)throw new Error("試算表裡找不到這一版例稿，沒有寫回。");
    const put=(j,val)=>sheetWrite(\`\${TPL_TAB}!\${colL(j)}\${row+1}\`,[[val]]);
    await put(iAck,"已知悉");await put(iAt,nowStr());
    r.ack="已知悉";TACKED.add(k);toast("已記下：知道了");renderSync();
  }catch(e){btn.disabled=false;btn.textContent="知道了";toast(e&&e.code?sheetErrText(e):((e&&e.message)||"寫入失敗"))}
}










const EX_FOLDERS=[{id:(window.GW_CFG||{}).exProc||"",lv:"01_採購單位"},{id:(window.GW_CFG||{}).exMine||"",lv:"02_履約助手公文範例"}].filter(f=>f.id);
const DRIVE="Google Drive", IDX_TAB="例稿索引", IDX_HEAD=["檔案ID","檔名","資料夾","修改時間","文別","情境","附件","全文","主文","索引時間","種類","階段"];

const ORD_TAB="承辦人交代", ORD_SEED=[
  "文字敘述中的金額一律寫「新臺幣123萬4,500元整」：前面加新臺幣，萬以上用萬，萬以下每三位加逗號，最後寫元整；只有表格裡純數字的欄位例外。",
  "驗收會議要依會議結果填製驗收紀錄，不可以用「勞務採購書面驗收情況表」；書面驗收情況表只用在書面驗收。",
  "契約變更條款第五條固定寫「本契約變更條款自雙方合意之日起生效」，不寫「自簽訂日起」。"];
let EXIDX=null, EXSYNC=null, ORDERS=null, ENG=null;
const MCP_CODES=["tool_error","needs_reauth","server_not_connected","not_in_manifest","approval_required","server_unavailable","selection_required","blocked_by_policy","not_granted","capability_disabled","capability_removed"];
function engErr(e,what){
  if(!(e&&e.code))return \`\${what}：\${(e&&e.message)||e}\`;
  if(MCP_CODES.includes(e.code)&&e.code!=="not_granted")return e.code==="tool_error"?\`公務帳號的 Apps Script 回報錯誤：\${String(e.message||"").slice(0,200)}\`:e.code==="server_unavailable"?"連不到公務帳號的 Apps Script，請重新整理頁面後再試。":\`公務帳號的 Apps Script 回報錯誤（\${e.code}）。\`;
  return sampleErr(e);
}

async function ordLoad(){
  if(ORDERS)return ORDERS;
  let t=null;try{t=await tabRead(ORD_TAB,"A1:B")}catch(e){t=null}
  if(!t||t.head.indexOf("交代")<0){ORDERS=[...ORD_SEED];try{await sheetPut(ORD_TAB,[["交代","更新時間"],...ORDERS.map(x=>[x,nowStr()])],2,0)}catch(e){}return ORDERS}
  ORDERS=t.rows.map(r=>r["交代"]).filter(Boolean);return ORDERS;
}

async function driveList(folder){
  const out=[];let tok="";
  for(let i=0;i<20;i++){
    const r=await mcp.callTool(DRIVE,"search_files",{query:\`parentId = '\${folder}' and trashed = false\`,pageSize:100,excludeContentSnippets:true,...(tok?{pageToken:tok}:{})},{cache:false});
    const p=payloadOf(r)||{};(p.files||[]).forEach(f=>{if(f.mimeType!=="application/vnd.google-apps.folder")out.push(f)});
    tok=p.nextPageToken;if(!tok)break;
  }
  return out;
}
const exMain=name=>{const b=String(name||"").replace(/\\.[A-Za-z0-9]{1,5}$/,""),m=b.match(/^(.+?)_附件\\s*[0-9０-９]/);return m?m[1]:""};
async function exIdxLoad(){
  const t=await tabRead(IDX_TAB,"A1:L").catch(()=>null);
  EXIDX=t&&t.head.indexOf("檔案ID")>=0?t.rows.filter(r=>r["檔案ID"]).map(r=>{const g=exGuess(r["檔名"],r["資料夾"]);return {id:r["檔案ID"],name:r["檔名"],lv:r["資料夾"],mod:r["修改時間"],kind:r["文別"],sit:r["情境"],att:r["附件"],main:r["主文"],at:r["索引時間"],cat:str(r["種類"])||g.cat,stg:str(r["階段"])||g.stg}}):[];
  EXIDX._len=t?t.len:0;return EXIDX;
}


const EX_STAGES=["招標決標","履約","驗收結案","保固"];
function exGuess(name,lv){
  const n=String(name||"").replace(/\\.[A-Za-z0-9]{1,5}$/,"");
  let cat=/須知|契約範本|授權原則|代碼表|所需文件/.test(n)?"參考":/簽(?!到|收)|函|通知單|發文/.test(n)&&!/表|紀錄\\(|切結書|聲明書|授權書|議程|摘要/.test(n)||/^\\d*_?函送/.test(n)?"公文":"附件";
  if(/~WRL|\\.tmp$/i.test(String(name||"")))cat="參考";
  if(exMain(name))cat="附件";
  const st=new Set();
  if(/契約變更|加帳|減帳|加減帳/.test(n)){st.add("履約");if(/驗收前/.test(n))st.add("驗收結案")}
  else if(/驗收|主驗|結算|完成履約事項|簽收及驗收/.test(n))st.add("驗收結案");
  else if(/保固/.test(n))st.add("保固");
  else if(/請購|評選|評審|投標|比價|議價|標單|標封|外標|公開徵求|公開閱覽|專家學者|價格以外|預估金額|預算編列|聲明書|身分關係|採購前自我檢核|規格審查|22條|後續擴充|契約範本|工作小組|委託代理|監辦/.test(n))st.add("招標決標");
  else if(/匯款|付款|期款|請款/.test(n)){st.add("履約");st.add("驗收結案")}
  else if(/會議紀錄|會議記錄|成果|審查|履約|人員|保密|收受/.test(n))st.add("履約");
  if(!st.size&&lv==="02_履約助手公文範例")st.add("履約");
  return {cat,stg:[...st].join("、")};
}
const exStg=x=>String(x.stg||"").split(/[、,，\\s]+/).filter(Boolean);
const exOk=x=>!!x.at&&x.kind!=="（讀不到文字）";

function scopeOf(E){
  const it=E.it,stage=E.stage||"",o=E.o;
  if(stage==="保固服務"||it&&(isWarranty(it.name)||isRefund(it.name)))return ["保固"];
  if(it&&["簽主驗","辦驗收","驗收紀錄","繳納保固金","簽付款","通知付款"].includes(stepOf(it)))return ["驗收結案"];
  if(stage==="履約保證金")return ["履約","驗收結案"];
  const sc=["履約"];if(o&&/驗收/.test([o.subject,o.purpose].join(" ")))sc.push("驗收結案");
  return sc;
}

const inScope=(x,scope)=>!exStg(x).length||exStg(x).some(g=>scope.includes(g));

const EXTXT=new Map();
async function exText(x){
  if(EXTXT.has(x.id))return EXTXT.get(x.id);
  let text="";
  try{const r=await mcp.callTool(DRIVE,"read_file_content",{fileId:x.id},{cache:false});const p=payloadOf(r)||{};text=String(p.fileContent||"").replace(/｜{3,}[裝訂線｜]*｜{3,}/g,"").replace(/SPEED Super Desk/g,"").trim()}catch(e){}
  EXTXT.set(x.id,text);return text;
}


async function exSync(onProg,scope){
  if(EXSYNC)await EXSYNC.catch(()=>{});
  EXSYNC=(async()=>{
    const say=(m,p)=>onProg&&onProg(m,p);
    say("讀取例稿索引…",0.02);
    const old=await exIdxLoad(),byId=new Map(old.map(x=>[x.id,x]));
    say("讀取雲端硬碟的範例資料夾…",0.08);
    const files=[];for(const F of EX_FOLDERS){(await driveList(F.id)).forEach(f=>files.push({...f,lv:F.lv}))}

    let reqStg=new Map();
    if(files.some(f=>!byId.has(f.id)&&f.lv==="02_履約助手公文範例")){try{const t=await tabRead(EXREQ_TAB,"A1:L");(t&&t.rows||[]).forEach(r=>{if(r["階段"]){if(r["例稿檔案ID"])reqStg.set(r["例稿檔案ID"],r["階段"]);if(r["檔名"])reqStg.set(String(r["檔名"]).replace(/\\.[A-Za-z0-9]{1,5}$/,""),r["階段"]);if(r["例稿檔名"])reqStg.set(String(r["例稿檔名"]),r["階段"])}})}catch(e){}}
    let changed=old.length!==files.length;
    const all=files.map(f=>{
      const o=byId.get(f.id);
      if(o&&o.mod===f.modifiedTime)return o;
      changed=true;
      const g=exGuess(f.title,f.lv),rs=reqStg.get(f.id)||reqStg.get(String(f.title).replace(/\\.[A-Za-z0-9]{1,5}$/,""));

      return {id:f.id,name:f.title,lv:f.lv,mod:f.modifiedTime,kind:"",sit:"",att:"",main:exMain(f.title),at:"",cat:o?o.cat:g.cat,stg:o?o.stg:(rs||g.stg)};
    }).sort((a,b)=>a.lv.localeCompare(b.lv)||a.name.localeCompare(b.name));
    const todo=all.filter(x=>!x.at&&x.cat!=="參考"&&inScope(x,scope));
    const bad=[];
    for(let i=0;i<todo.length;i++){
      const x=todo[i];say(\`整理新範例 \${i+1}／\${todo.length}：\${x.name}\`,0.15+0.8*i/Math.max(1,todo.length));
      const text=await exText(x);
      if(text.length<30){bad.push(x.name);Object.assign(x,{kind:"（讀不到文字）",at:nowStr()});continue}
      let o={};
      try{
        const {text:t}=await sample(\`下面是一份政府機關委外案履約管理用的\${x.lv==="01_採購單位"?"採購單位例稿或空白書表":"公文範例（已去個資，〔〕是去掉的資訊）"}，檔名「\${x.name}」。請用 JSON 回答（只輸出 JSON）：{"文別":"簽／便簽／函／書函／開會通知單／書表／其他","情境":"一到兩句：什麼情況下寫的、要辦成什麼事（例如：廠商第1期第2次交付成果，第一次交件就同意收受，該期還有交付未交，另案辦查驗付款）","附件":"這份公文附了哪些附件、各是什麼種類（原樣附上既有文件／從契約或需求說明書截取／填寫制式書表／新製作／多份合併）；書表寫它是什麼表、要填哪些欄位；沒有寫無","種類":"公文／附件／參考（公文＝簽、便簽、函、開會通知單；附件＝要填或附上的書表、清單、紀錄格式；參考＝契約範本、須知、規定，不是拿來照寫的）","階段":"招標決標、履約、驗收結案、保固 之中適用的，可以多個，用「、」分開"}\\n\\n==== 內容 ====\\n\${text.slice(0,12000)}\`,{modelTier:"default"});
        o=JSON.parse(String(t).slice(String(t).indexOf("{"),String(t).lastIndexOf("}")+1));
      }catch(e){o={}}
      const st=str(o["階段"]).split(/[、,，\\s]+/).filter(g=>EX_STAGES.includes(g)).join("、");
      Object.assign(x,{kind:str(o["文別"])||"其他",sit:str(o["情境"]),att:str(o["附件"]),at:nowStr()});
      if(!x.stg&&st)x.stg=st;
      if(["公文","附件","參考"].includes(str(o["種類"]))&&!byId.has(x.id))x.cat=str(o["種類"]);
    }
    EXIDX=all;
    if(changed||todo.length){
      say("寫回例稿索引…",0.97);
      try{await sheetPut(IDX_TAB,[IDX_HEAD,...all.map(x=>[x.id,x.name,x.lv,x.mod,x.kind,x.sit,x.att,"",x.main,x.at,x.cat,x.stg])],IDX_HEAD.length,old._len||0)}
      catch(e){console.warn("例稿索引沒有寫回試算表：",(e&&e.message)||e)}
    }
    return {all,added:todo.length,bad};
  })();
  try{return await EXSYNC}finally{EXSYNC=null}
}
const exCatalog=list=>list.map(x=>\`[\${x.id}] \${x.lv==="01_採購單位"?"【採購單位】":""}\${x.name}｜\${x.kind||""}\${x.main?\`｜是「\${x.main}」的附件\`:""}\${x.sit?\`｜情境：\${x.sit}\`:""}\${x.att&&x.att!=="無"?\`｜附件：\${x.att}\`:""}\`).join("\\n");

function vendorFull(c){const r=arSheetRows(c).find(o=>o.from&&!fromOwn(o)&&!/__ORG__/.test(o.from));return (r&&r.from)||c.vendor||""}
function caseFacts(c,focus){
  const raw=c.raw||{},L=[];
  L.push(\`案名：\${c.full||c.name}（簡稱 \${c.name}）\`,\`案號：\${cgNo(c)||c.no||"○○"}\`,\`廠商：\${vendorFull(c)||"○○"}（簡稱 \${c.vendor||"○○"}）\`,
    \`契約總價：\${c.amount?\`\${money(c.amount)}（文字寫「\${twd(c.amount)}」）\`:"○○"}\`,\`履約期間：\${c.period||"○○"}\`,startFacts(c),\`履約狀態：\${raw["履約狀態"]||"履約中"}\`);
  const line=x=>{const d=dueText(x);return \`- \${x.name}｜\${x.type}｜\${x.st==="done"?"已完成":x.st==="run"?"進行中":x.st==="chg"?"已變更":"未完成"}\${d?\`｜\${d}\`:""}\${x.amt?\`｜\${money(x.amt)}\`:""}\${x.pay?\`｜付款條件：\${x.pay}\`:""}\${x.fund?\`｜經費科目：\${x.fund}\`:""}\${x.note?\`｜依據：\${x.note}\`:""}\${x.memo?\`｜備註：\${x.memo}\`:""}\`};
  L.push("","==== 契約基準（各階段） ====",...c.stages.map(s=>\`\${s.name}\\n\${s.items.filter(x=>x.st!=="chg").map(line).join("\\n")}\`));
  if(focus&&focus.it){
    const it=focus.it,d=delivNo(c,it,focus.o&&sub(it)===3?folderRows(c,focus.o).find(x=>!x.other&&sub(x)===1):null);
    L.push("","==== 這次對應的契約基準項目（程式算好的事實） ====",line(it));
    if(d)L.push(\`這次在契約上是\${d.m>1?\`第\${d.n}期第\${d.k}次繳交（本期共 \${d.m} 次）\`:\`第\${d.n}期（本期只有一次繳交）\`}；優規不佔次數。\${sub(it)===3?"這次是修正後再次繳交（二次繳交）。":sub(it)===1?"這次是第一次繳交，不是修正後再交。":""}\`);
    if(it.kind==="期"&&it.date)L.push(\`契約期限 \${rocS(it.date)}\${focus.date?\`，實際 \${rocS(focus.date)}，\${focus.date>it.date?"逾期":"符合期限"}\`:""}\`);
    const st=c.stages.find(s=>s.items.includes(it)),per=c.stages.filter(s=>periodic(s.name)).map(s=>+s.name.match(/\\d+/)[0]);
    if(st&&periodic(st.name)){const n=+st.name.match(/\\d+/)[0],left=st.items.filter(x=>!x.other&&sub(x)===1&&x.st!=="done"&&x.st!=="chg"&&x!==it);L.push(\`本期是第 \${n} 期，全案共 \${Math.max(...per)} 期\${n===Math.max(...per)?"（最後一期：之後辦驗收付款）":st.items.some(x=>!x.other&&sub(x)===5&&x.st!=="chg")?"（之後辦查驗付款）":"（本期沒有期款，不辦查驗付款，款項併入後面的期別支付）"}；本期還沒交的契約繳交：\${left.length?left.map(x=>bareName(x.name)).join("、"):"沒有"}\`)}
  }
  const evs=c.events||[];
  L.push("","==== 契約外事項 ====",evs.length?evs.map(e=>\`- \${e.name}（\${e.type}，\${e.open?"進行中":"已結案"}）\${e.recs.map(r=>\`｜\${r.date} \${r.label}\`).join("")}\`).join("\\n"):"沒有");
  const docs=arSheetRows(c).filter(o=>o.id&&/^已寫入/.test(o.status||"")).sort((a,b)=>accDate(a).localeCompare(accDate(b)));
  L.push("","==== 這個案件對帳過的公文（附件要附前案公文時，用這裡的檔案ID） ====",docs.length?docs.map(o=>\`[\${o.id}] \${accDate(o)?rocS(accDate(o)):""}｜\${o.file}｜\${o.kind||""}｜\${o.from||""}\${o.docNo?\`｜\${o.docNo}\`:""}\${o.agNo?\`｜機關文號 \${o.agNo}\`:""}｜對帳：\${o.okStage||""} \${o.okSub||""}｜資料夾 \${fixStage(o,c)}\${o.subject?\`｜主旨：\${o.subject}\`:""}\`).join("\\n"):"（還沒有）");
  const own=ownOf(c);
  if(own.length)L.push("","==== 承辦人之前自己補的附件（以後要附同一種文件就用這個檔：動作「合併」，檔案填這裡的檔案ID；名稱是當初那張附件的名稱，檔案內容可能是承辦人用來代替的文件） ====",...own.map(o=>\`[\${o.id}] \${o.item}｜檔名：\${o.file}\`));
  return L.join("\\n");
}
const SECTION_HINT="契約可截取的段落：封面、契約基本資訊、履約標的、契約價金、付款辦法、履約期限、驗收、保證金、逾期違約金、保固、契約變更；需求說明書（RFP）：封面與目錄、計畫範圍、工作項目、交付項目與期程（查核點）、人員資格、服務水準、驗收、保固服務。";

function taskText(E){
  const c=E.c;let t;
  if(E.kind==="respond"){const o=E.o;t=\`對方來了一份公文，要用公文回應：\\n檔名：\${o.file}\\n檔案ID：\${o.id}\\n文別：\${o.kind||""}\\n來文機關：\${o.from||""}\\n發文字號：\${o.docNo||""}\\n發文日：\${o.docDate||""}\\n主旨：\${o.subject||""}\\n內容重點：\${o.gist||""}\\n公務端 AI 判讀：\${o.purpose||""}\\n所在資料夾：\${fixStage(o,c)}\\n收文日（已寫入契約基準的實際日期）：\${E.date?rocW(E.date):"○○"}\\n對應的契約基準：\${E.it?\`\${E.stage}：\${subLabel(E.it,E.stage)}\`:"（沒對到）"}\${E.step?\`\\n查核點步驟：\${E.step}\`:""}\`}
  else if(E.step){const L=E.step.split(/\\n/);t=\`承辦人主動要辦這一項的公文：\${E.stage}「\${delivBase(E.it)}」的步驟「\${L[0]}」\\n\${L.slice(1).join("\\n")}\`}
  else t=\`承辦人主動要辦這一項的公文：\${E.stage}「\${E.it.name}」\\n（契約基準：\${E.it.st==="done"?"已完成":E.it.st==="run"?"進行中":"未完成"}\${dueText(E.it)?\`，\${dueText(E.it)}\`:""}\${E.it.memo?\`；備註：\${E.it.memo}\`:""}）\`;
  return t+(E.intent?"\\n承辦人要辦的事："+E.intent:"");
}

function stepCtx(c,S){
  if(S.kind==="pay"){const d=S.d;return \`\${S.label}
這一期查驗付款簽：\${d.st==="done"&&d.actual?"已奉核 "+rocS(d.actual):"還沒記錄奉核日"}；本期金額 \${d.amt?money(d.amt):"○○"}。
這是查驗付款的第 \${S.n} 步（共兩步：①公文簽辦＝簽辦本期查驗及付款；②通知完成付款＝款項撥付後函知廠商）。\`}
  const ch=chainOf(c.items,S.d);
  const hist=[\`成果繳交：\${S.d.actual?"收到 "+rocS(S.d.actual):"還沒收到"}\`,...ch.map(x=>{const ci=chainInfo(x);return \`\${stepLabel(ci.kind,ci.n)}：\${x.st==="done"?"完成 "+(x.actual?rocS(x.actual):""):"未完成"}\${x.date?\`（期限 \${rocS(x.date)}）\`:""}\`})];
  return \`\${S.label}
這個查核點目前的步驟：\${hist.join("；")}
這是第 \${S.n} 次\${S.kind==="review"?"審查（通常是擬審查結果的簽或函）":"成果繳交"}。\`;
}

function draftable(o,s){
  const c=caseOf(s.caseUrl),it=findItem(c,s.rowUrl);

  return !!it&&s.mode!=="x"&&!fromOwn(o)&&!!respKind(it,s.stage,s);
}

function respKind(it,stage,s){
  if(!it)return "";
  if(isRefund(it.name))return "refund";
  if(isPerfBond(it)||stepOf(it)==="繳納保固金")return "bond";
  if(isDelivRow(it,stage)){const sp=s&&stepOfState(s);return !sp||sp.kind==="deliv"?"deliv":""}
  if(!/工作會議/.test(it.name)&&!isChain(it)&&(/第\\s*\\d+\\s*次/.test(it.name)||/^\\s*優規/.test(it.name)))return "regular";
  return "";
}
const BOND_DT={"b1":"送回收據（簽稿併陳）","b2":"簽備查"};
const BOND_INTENT={
  b1:"送回收據（簽稿併陳）：簽陳廠商已繳納履約保證金、出納單位已開立收據，擬函送收據給廠商；簽與函稿一起擬，照「送收據核准簽稿」範例的寫法。繳納日期、金額、繳納方式依來文與契約，案件事實找不到就問承辦人。附件通常是決標紀錄與收據影本；收據是出納單位開的，由承辦人自己附。",
  b2:"簽備查：簽陳廠商已繳納履約保證金（繳納日期、金額、繳納方式依來文與契約，案件事實找不到就問承辦人），文陳閱後存查；不發函給廠商，不要擬函稿。有履約保證金簽備查的範例就照範例；沒有的話，事實的交代方式參考「送收據核准簽稿」範例的說明段，擬辦改成存查。"};
const bondDt=s=>BOND_DT[s&&s.dtype]?s.dtype:"b1";
const RESP_DT={"4":"收到成果，先存查（審查另案辦理）","1":"審查有意見 → 簽修正意見（簽稿併陳）","2":"審查沒意見 → 同意收受"};
function respIntent(it,s){
  const k=respKind(it,s.stage,s);
  if(k==="bond"&&isPerfBond(it))return BOND_INTENT[bondDt(s)];
  if(k==="bond")return "簽辦收訖：簽陳已收到廠商繳納的保證金（金額、繳納方式、收據或保證書依來文與契約），擬收訖存查。";
  if(k==="regular")return "收到廠商送來的定期工作成果或報告，簽收受存查。";
  if(k==="deliv"){const d=RESP_DT[s.dtype]?s.dtype:"4";
    return d==="1"?"審查有意見：簽修正意見，並擬函請廠商限期修正（簽稿併陳）。審查意見的實質內容由承辦人提供，沒有就問。"
      :d==="2"?"審查沒意見：簽同意收受這次成果（付款或驗收另案辦理）。"
      :"收到成果，先簽存查；審查另案辦理，這份公文不要寫審查結論。"}
  return "";
}
const respSel=(it,s,dis)=>respKind(it,s.stage,s)==="bond"&&isPerfBond(it)?\`<div class="s-dopt"><b>擬稿</b><label><select data-f="dtype"\${dis}>\${Object.entries(BOND_DT).map(([v,t])=>opt(v,t,v===bondDt(s))).join("")}</select></label></div>\`:respKind(it,s.stage,s)==="deliv"?\`<div class="s-dopt"><b>擬稿</b><label><select data-f="dtype"\${dis}>\${Object.entries(RESP_DT).map(([v,t])=>opt(v,t,v===(RESP_DT[s.dtype]?s.dtype:"4"))).join("")}</select></label></div>\`:"";

function initKind(it,step){
  if(step)return step.kind==="review"?"review":step.kind==="pay"?(step.n===2?"payNote":"pay"):"";
  if(isChain(it)){const ci=chainInfo(it);return ci&&ci.kind==="review"?"review":""}
  if(/工作會議/.test(it.name))return "meet";
  if(isPerfBond(it))return "bond";
  const st=stepOf(it);if(["簽主驗","辦驗收","驗收紀錄","簽付款","通知付款"].includes(st))return st;
  if(st)return "";
  return sub(it)===5?"pay":"";
}
const initIntent=(it,step)=>({meet:"簽陳這一次專案工作會議的會議紀錄（會議紀錄核准簽）。","辦驗收":"擬驗收的開會通知單：通知廠商與相關單位辦理驗收的時間、地點。","驗收紀錄":"簽陳驗收紀錄核准（附驗收紀錄）。只擬簽，不發函。","通知付款":"函知廠商最後一期款項已付訖（通知付款），並檢送結算驗收證明書（結案證明）。只擬函，不擬簽。",pay:"簽辦這一期的查驗付款。",payNote:"函知廠商這一期款項已撥付（查驗付款的第2步：通知完成付款）。照「發文抄本」「匯款發文」「撥款發文」「通知已匯款」這類付款通知函範例的寫法：回復廠商的請款來函，說明本期款已匯入廠商指定帳戶，請查照。只擬函，不擬簽，不需要附件。撥付金額依契約基準本期金額；撥付日期找不到就用〔〕留空。","簽付款":"簽辦最後一期的付款。"})[initKind(it,step)]||"";



// 從案件頁格子擬過稿（還沒完成）的格子加深綠外框：擬稿完成時在該列備註記「M/D 網頁擬稿：步驟名」；
// 還沒有自己一列的格子（通知完成付款、暫時的驗收紀錄）記在上一步那列
const draftKey=x=>x._lab||stepOf(x)||STEP_NAME[sub(x)]||"擬稿";
const markUrl=it=>it._virt?String(it.url).replace(/^virt:/,"").replace(/#.*$/,""):it.url;
const drafted=(c,x,key)=>x.st!=="done"&&x.st!=="chg"&&String((c.items.find(y=>y.url===markUrl(x))||{}).memo||"").includes(\`網頁擬稿：\${key}\`);
async function engMark(E){
  const {url,key}=E.mark,row=E.c.items.find(y=>y.url===url);
  if(!row||String(row.memo||"").includes(\`網頁擬稿：\${key}\`))return;
  const memo=appendMemo(row.memo,\`\${+T.month}/\${+T.day} 網頁擬稿：\${key}\`);
  try{await notionUpdate(url,{"備註":memo});row.memo=memo;render()}catch(e){}
}
function engOpen(E){
  ENG={...E,phase:"",prog:0,busy:"",err:"",plan:null,picked:[],answers:{},draft:"",docs:[],atts:[],jobAt:"",jobLocal:null};
  ddCur={c:E.c,it:E.it,lab:"實際日期",pick:"eng"};
  $("dd-title").textContent=E.kind==="respond"?\`回應：\${E.o.file||E.o.subject||"來文"}\`:\`簽辦：\${E.it.name}\`;
  ddMode("eng");$("done-dlg").classList.add("wide");if(!$("done-dlg").open)$("done-dlg").showModal();
  engRender();engRun();
}
async function engRun(){const E=ENG;if(!E)return;await engPlan();if(ENG===E&&E.plan&&!E.err)await engDraft()}

function engProg(m,p){
  if(!ENG)return;
  p=ENG.busy==="plan"?(p||0)*0.35:0.35+(p||0)*0.65;ENG.phase=m;ENG.prog=Math.round(p*100);
  const el=$("dd-eng").querySelector(".acc-st.pg");
  if(el){el.querySelector("i").style.width=ENG.prog+"%";el.querySelector("span").textContent=m;el.querySelector("b").textContent=ENG.prog+"%"}else engRender();
}
function engRender(){
  const box=$("dd-eng"),E=ENG;if(!E)return;
  const bar=()=>\`<div class="acc-st pg"><i style="width:\${E.prog}%"></i><span>\${esc(E.phase||"準備中…")}</span><b>\${E.prog}%</b></div>\`;
  const fin=E.docs.length&&E.busy!=="plan"&&E.busy!=="draft";

  if(!fin&&E.busy!=="draft"){
    box.innerHTML=E.busy?bar():\`<p class="hint-err">\${esc(E.err||(E.draft?"這次的草稿讀不出公文內容":"擬稿沒有完成"))}</p><div class="btns"><button class="btn sm" type="button" data-eng-act="rerun">重新擬稿</button></div>\${E.draft?\`<textarea class="mt-ta" data-eng="draft" aria-label="草稿">\${esc(E.draft)}</textarea>\`:""}\`;
    return;
  }

  const dis=E.busy?" disabled":"";
  let h=E.busy&&E.phase?bar():"";
  $("done-dlg").classList.add("big");
  h+=\`<textarea class="mt-ta" data-eng="draft" aria-label="草稿"\${E.busy==="draft"?" readonly":""}>\${esc(draftView(E.draft))}</textarea>\`;
  if(E.err)h+=\`<p class="hint-err">\${esc(E.err)}</p>\`;
  if(fin){
    const b=[];
    E.docs.forEach((d,i)=>{b.push(\`<button class="btn sm" type="button" data-eng-dl="docx:\${i}"\${dis}>\${esc(d.kind)} Word</button>\`);if(docKind(d.kind).json)b.push(\`<button class="btn sm" type="button" data-eng-dl="json:\${i}"\${dis}>\${esc(d.kind)} 公文系統 JSON</button>\`)});
    if(E.atts.some(a=>a.how)&&!E.jobAt)b.push(\`<button class="btn sm" type="button" data-eng-act="send"\${dis}>送公務端製作附件</button>\`);
    h+=\`<div class="btns" style="align-items:center">\${b.join("")}</div>\`;
    if(E.jobAt){const j=ATTJOBS.find(x=>x.at===E.jobAt&&pid(x.url)===pid(E.c.url))||E.jobLocal;if(j)h+=\`<div id="eng-job" class="att-note">\${attWhere(j)}</div>\`}
  }
  box.innerHTML=h;
  const ta=box.querySelector('textarea[data-eng="draft"]');if(ta&&E.busy==="draft")ta.scrollTop=ta.scrollHeight;
}

const draftView=t=>String(t||"").replace(/【附件】[\\s\\S]*?(?=【[^】]+】|$)/,"").replace(/\\n{3,}/g,"\\n\\n");

function docKind(k){k=String(k||"");return /開會通知/.test(k)?{t:"notice",json:true}:/便簽/.test(k)?{t:"note",json:true}:/^函|函稿|書函/.test(k)?{t:"letter",json:!/書函/.test(k)}:/簽/.test(k)?{t:"sign",json:true}:{t:"sign",json:false}}

async function engPlan(){
  const E=ENG;if(!E||E.busy)return;
  if(!sample||!mcp){E.err="這個檢視不能使用 國網 AI 或連接器，請重新整理頁面。";engRender();return}
  E.busy="plan";E.err="";E.plan=null;E.draft="";E.docs=[];E.atts=[];E.jobAt="";engProg("整理範例…",0.02);
  try{
    const scope=scopeOf(E);
    const ex=await exSync((m,p)=>engProg(m,0.02+0.5*p),scope);
    const ord=await ordLoad();await ownLoad();
    engProg("國網 AI 正在理解這次要辦的事…",0.55);
    const usable=ex.all.filter(x=>exOk(x)&&x.cat!=="參考"&&inScope(x,scope));
    const docs=usable.filter(x=>x.cat==="公文"),atts=usable.filter(x=>x.cat!=="公文");
    const prompt=\`你是__ORG____UNIT__辦理委外案的承辦人助手。承辦人要辦一份公文，請先看懂情況、挑範例、列出要問承辦人的事與附件計畫，還不要擬稿。
今天是民國 \${+T.year-1911} 年 \${+T.month} 月 \${+T.day} 日。

==== 這次的任務 ====
\${taskText(E)}
承辦人的指示：（沒有寫）

==== 案件事實 ====
\${caseFacts(E.c,{it:E.it,o:E.o,date:E.date})}

==== 承辦人交代（一定遵守） ====
\${ord.map((x,i)=>\`\${i+1}. \${x}\`).join("\\n")||"（沒有）"}

==== 公文範例目錄（範圍：\${scope.join("＋")}；【採購單位】層級最高：段落結構與要交代的事以它為準；其他是承辦人過去的公文，去個資後〔〕是拿掉的資訊） ====
\${exCatalog(docs)||"（這個範圍沒有公文範例）"}

==== 附件範例目錄（書表、清單、紀錄格式；決定附件時參考） ====
\${exCatalog(atts)||"（這個範圍沒有附件範例）"}

==== 請回答（只輸出一個 JSON，不要其他文字） ====
{"理解":"用兩三句說明：這是什麼情況、要用什麼公文、達成什麼事；有不同處理方式時說你依什麼判斷",
 "文別":["要擬的公文，依順序，例如 便簽，或 便簽 與 函（簽稿併陳），或 開會通知單"],
 "例稿":["挑 2～5 份最像的範例的檔案ID；同類情境、同一步驟優先，有對應的【採購單位】例稿一定要挑；範例的附件檔（是某某的附件）有用就一起挑"],
 "要問":[{"key":"q1","問題":"擬稿前一定要承辦人決定或提供、案件事實裡找不到的事（例如審查意見重點、修正期限、開會時間地點、主驗人）","預設":"可以先帶入的值，沒有就空字串"}],
 "附件":[{"編號":"1","名稱":"附件名稱","種類":"原樣附上／從契約截取／從需求說明書截取／填寫書表／新製作／多份合併／粘存單（付款用的支出憑證粘存單）／自己附","說明":"從哪裡來或怎麼做；填寫書表時寫出附件範例目錄裡那份書表的完整檔名"}]}
附件範例目錄裡有對應的空白書表（例如檔名「空白-」開頭的查驗紀錄）時，種類用「填寫書表」照那份表填，不要自己新製作；有填過的範例（檔名「…_附件N-…」）就參考它的寫法。
不會真的去問承辦人：「要問」的每一項，請在「預設」寫你依案件事實、範例與一般做法自己決定的答案（真的無從判斷就寫「用○○留空」），擬稿時直接照這些答案寫。\`;
    const {text}=await sample(prompt,{modelTier:"complex",onText:({text})=>engProg("國網 AI 正在理解這次要辦的事…",Math.min(0.97,0.55+text.length/2500))});
    if(ENG!==E)return;
    const P=JSON.parse(String(text).slice(String(text).indexOf("{"),String(text).lastIndexOf("}")+1));
    E.plan=P;E.picked=(P.例稿||[]).filter(id=>(EXIDX||[]).some(x=>x.id===id));
    (P.要問||[]).forEach(q=>{if(E.answers[q.key]==null&&q.預設)E.answers[q.key]=q.預設});
    E.busy="";E.phase="";
  }catch(e){if(ENG!==E)return;E.busy="";E.phase="";E.err=engErr(e,"看懂情況失敗");engRender()}
}
const ACT_GUIDE=\`附件指令（每個附件一行 JSON，依公文內文的附件順序）：
{"編號":"1","名稱":"附件名稱","動作":"整份","文件":"契約" 或 "RFP"}
{"編號":"2","名稱":"…","動作":"截頁","文件":"契約" 或 "RFP","標記":[["交付項目","查核點"]]}　（標記每組是同一段的幾種叫法，可以多組）
{"編號":"3","名稱":"…","動作":"合併","檔案":["對帳過的公文的檔案ID", …]}　（前案公文、各期來文與收受簽等，依序合併成一份）
{"編號":"4","名稱":"…","動作":"交付文件","關鍵字":"廠商交付的文件名稱"}　（只有回應來文時能用：從來文所在資料夾挑廠商交付的檔）
{"編號":"5","名稱":"…","動作":"填表","書表":"書表檔名","ops":[…]}　（填寫制式書表，ops 寫法見書表結構說明）
{"編號":"6","名稱":"…","動作":"新製作","內容":{"標題":"…","段落":["…"],"表格":[["欄1","欄2"],["…","…"]],"結尾":["…"]}}　（例如審查意見表）
{"編號":"7","名稱":"支出憑證粘存單","動作":"粘存單","粘存單":{"所屬年度":"今年的民國年度（付款當年，不是履約年度）","用途說明":"支付廠商全名「案件全名」（契約編號：○○）第N期款","金額":本次付款金額數字,"科目":"依契約基準這一期付款列的「經費科目」寫，每個計畫兩行：「工作計畫-分支計畫: （工作計畫名稱）--（分支計畫名稱）」換行「用途別科目：2000業務費-2018資訊服務費支應50萬3,000元」；這一期有好幾個計畫或科目，就一組一組往下寫（同一張粘存單），各寫各的金額，金額寫成「50萬3,000元」「257萬元」；用途別科目要寫出大類（2000業務費、3000設備及投資）；這一期沒有經費科目就填空字串，不可沿用別期或自己推測"}}　（付款要附的支出憑證粘存單／黏存單一律用這個，公務端會複製案件資料夾裡上一期的粘存單或用書表範本改好）
{"編號":"8","名稱":"…","動作":"自己附","原因":"…"}　（上面都做不到、或要承辦人自己準備的）
簽稿併陳時，簽的附件編號用 1、2、3…；函的附件另外編號，用「函1」「函2」…（檔名會是「函附件1-名稱」）。\`;

async function engDraft(){
  const E=ENG;if(!E||E.busy||!E.plan)return;
  E.busy="draft";E.err="";E.draft="";E.docs=[];E.atts=[];E.jobAt="";engProg("讀取範例全文與書表…",0.03);
  try{
    const ord=await ordLoad(),ex=(EXIDX||[]).filter(x=>E.picked.includes(x.id));

    const texts={};for(const x of ex){engProg(\`讀取範例全文：\${x.name}\`,0.03);texts[x.id]=await exText(x)}
    let forms=[];try{forms=await formsAll()}catch(e){}
    const wantForms=(E.plan.附件||[]).filter(a=>/書表/.test(a.種類||"")).map(a=>a.名稱+" "+(a.說明||""));
    const pickF=forms.filter(f=>wantForms.some(w=>{const full=String(f["檔名"]).replace(/\\.[a-z]+$/i,""),n=full.replace(/^空白[-_－\\s]{0,}/,"").replace(/^\\d+[_\\-\\s]{0,}/,"");return n.length>=3&&(w.includes(full)||w.includes(n)||n.split(/[（(]/)[0].length>=3&&w.includes(n.split(/[（(]/)[0]))}));
    const qa=(E.plan.要問||[]).map(q=>\`\${q.問題}：\${(E.answers[q.key]??"").trim()||"（沒填，用○○留空）"}\`).join("\\n");
    const prompt=\`你是__ORG____UNIT__辦理委外案的承辦人，要擬一份公文。公文要像機關承辦人寫的：依範例的段落順序、每段要交代的事、用語與附件寫法，換成本案的實際情況。範例裡〔〕是去個資拿掉的資訊、方括號說明是被抽象化的專案內容；範例的案名、廠商、日期、文號、金額都是別案的，一律不可沿用。案件事實裡找不到的日期、文號、金額、條次，用「○○」留空，不可捏造。範例裡和這次情況不符的段落與字樣（例如這次是第一次交件就同意收受，就不要寫修正後、二次繳交）都不要用。
今天是民國 \${+T.year-1911} 年 \${+T.month} 月 \${+T.day} 日。

==== 這次的任務 ====
\${taskText(E)}
承辦人的指示：（沒有寫）
你先前的理解：\${E.plan.理解||""}
要擬的公文：\${(E.plan.文別||[]).join("＋")||"依情況判斷"}

==== 承辦人的回答 ====
\${qa||"（沒有要問的）"}

==== 承辦人交代（一定遵守，優先於範例） ====
\${ord.map((x,i)=>\`\${i+1}. \${x}\`).join("\\n")||"（沒有）"}

==== 案件事實 ====
\${caseFacts(E.c,{it:E.it,o:E.o,date:E.date})}

==== 範例全文\${ex.some(x=>x.lv==="01_採購單位")?"（【採購單位】例稿層級最高）":""} ====
\${ex.map(x=>\`---- \${x.lv==="01_採購單位"?"【採購單位】":""}\${x.name}（\${x.kind||""}\${x.main?\`，是「\${x.main}」的附件\`:""}） ----\\n\${(texts[x.id]||"").slice(0,9000)}\`).join("\\n\\n")||"（沒有範例：依一般公文架構擬）"}

==== 可用的資源 ====
\${SECTION_HINT}
\${pickF.length?\`書表結構（填表用）：\\n\${pickF.map(f=>\`「\${f["檔名"]}」：\${String(f["結構"]||"").slice(0,12000)}\`).join("\\n")}\\n\${MT_SHEET}\`:"（這次沒有要填的書表）"}

==== 輸出格式（不要用 Markdown 符號） ====
每份公文一段，標題寫【公文1：文別】【公文2：文別】…，內容一行一段，不要空行：
- 簽：「附件：」一行（沒有附件就省略）、「主旨：」一行、「說明：」單獨一行，其後每項一行以「一、」開頭、子項以「(一)」開頭；「擬辦：」一行，其後每項一行以「一、」開頭（只有一段就寫在「擬辦：」同一行）。
- 便簽：從「一、」開始，子項以「(一)」開頭；不寫「便簽」兩字、不寫「附件：」行。
- 函：「附件：」一行、「主旨：」一行、「說明：」單獨一行，其後每項一行以「一、」開頭，最後「正本：」「副本：」各一行。
- 開會通知單：第一行「__ORG__ 開會通知單(稿)」，其後每欄一行「欄名：內容」（受文者、發文日期、發文字號、速別、密等及解密條件或保密期限、附件、開會事由、開會時間、開會地點、主持人、聯絡人及電話、出席者、列席者、副本），「備註：」單獨一行，其後每點一行以「一、」開頭。
【附件】
\${ACT_GUIDE}
【請承辦人確認】每行一件：○○留空或你不確定、需要承辦人補或決定的地方\`;
    engProg("國網 AI 正在擬稿…",0.1);
    let last=0;
    const {text}=await sample(prompt,{modelTier:"complex",onText:({text})=>{E.draft=text;if(ENG!==E)return;engProg("國網 AI 正在擬稿…",Math.min(0.97,0.1+0.87*(1-Math.exp(-text.length/2600))));const now=Date.now();if(now-last>500){last=now;const ta=$("dd-eng").querySelector('textarea[data-eng="draft"]');if(ta){ta.value=draftView(text);ta.scrollTop=ta.scrollHeight}}}});
    if(ENG!==E)return;
    E.draft=text;engParse(E,forms);E.busy="";E.phase="";engRender();
    if(E.mark&&String(text||"").trim())engMark(E);
  }catch(e){if(ENG!==E)return;E.busy="";E.phase="";E.err=engErr(e,"擬稿失敗");engRender()}
}
function engDocs(t){
  t=String(t||"");const secs=[],re=/【公文\\s*\\d+\\s*[：:]\\s*([^】]+)】/g;let m;const idx=[];
  while((m=re.exec(t)))idx.push({k:m[1].trim(),s:m.index,e:m.index+m[0].length});
  const stop=t.search(/【附件】|【請承辦人確認】/);
  idx.forEach((x,i)=>{const end=i+1<idx.length?idx[i+1].s:(stop>x.e?stop:t.length);secs.push({kind:x.k,text:t.slice(x.e,end).trim()})});
  return secs.filter(s=>s.text);
}
function engParse(E,forms){
  const t=String(E.draft||"");
  E.docs=engDocs(t);
  const part=h=>{const i=t.indexOf("【"+h+"】");if(i<0)return "";const r=t.slice(i+h.length+2),j=r.search(/【[^】]+】/);return (j<0?r:r.slice(0,j)).trim()};
  const docsById=new Map([...arSheetRows(E.c).filter(o=>o.id).map(o=>[o.id,o]),...ownOf(E.c).map(o=>[o.id,{file:o.file}])]);
  E.atts=part("附件").split("\\n").map(l=>l.trim()).filter(l=>l.startsWith("{")).map(l=>{try{return JSON.parse(l)}catch(e){return null}}).filter(Boolean).map(a=>{
    const x={...a,編號:String(a.編號??""),名稱:String(a.名稱||"附件")};
    if(a.動作==="整份")x.how=\`\${a.文件==="RFP"?"需求說明書":"契約"}整份\`;
    else if(a.動作==="截頁")x.how=\`從\${a.文件==="RFP"?"需求說明書":"契約"}截取：\${(a.標記||[]).map(g=>[].concat(g)[0]).join("、")}\`;
    else if(a.動作==="合併"){const ok=(a.檔案||[]).filter(id=>docsById.has(id));x.files=ok.map(id=>({id,說明:docsById.get(id).file}));x.how=ok.length?\`合併：\${x.files.map(f=>f.說明).join("、")}\`:"";if(!ok.length)x.原因="找不到要合併的公文"}
    else if(a.動作==="交付文件"){if(E.kind==="respond"&&E.o.id)x.how=\`從來文所在資料夾找「\${a.關鍵字||x.名稱}」\`;else x.原因="不是回應來文，找不到廠商交付的檔"}
    else if(a.動作==="填表"){const f=forms.find(r=>String(r["檔名"])===String(a.書表))||forms.find(r=>String(a.書表||"").length>=3&&String(r["檔名"]).includes(String(a.書表).replace(/\\.[a-z]+$/i,"")));if(f){x.form={key:f["書表鍵"],id:f["檔案ID"]};x.how=\`填寫書表「\${f["檔名"]}」\`}else x.原因=\`書表分頁找不到「\${a.書表||""}」\`}
    else if(a.動作==="新製作")x.how="由 AI 寫好內容，公務端做成 Word＋PDF";
    else if(a.動作==="粘存單")x.how="複製上一期的粘存單，改年度、用途、金額";
    else x.原因=a.原因||"請自己附";
    return x;
  });
}

async function engDownload(spec,btn){
  const E=ENG;if(!E)return;const [kind,i]=spec.split(":"),d=E.docs[+i];if(!d)return;
  if(!downloads){toast("這個檢視不能下載檔案，請重新整理頁面");return}
  const k=docKind(d.kind),ymd=\`\${+T.year-1911}\${T.month}\${T.day}\`,nm=\`\${ymd}\${safeSeg(E.c.name,20)}\${safeSeg(E.kind==="respond"?bareSeg(String(E.o.file||"").replace(/\\.[a-z0-9]+$/i,"")).slice(0,16)||"回應":bareName(E.it.name).slice(0,16),20)}_\${safeSeg(d.kind,10)}\`;
  btn.disabled=true;
  try{

    const dd=engDocs(E.draft)[+i]||d;
    if(k.t==="note"){const g=noteGroup(dd.text);if(!g.items.length&&!g.head)throw new Error("找不到便簽內容");if(kind==="docx")await downloads.save({filename:nm+".docx",data:await noteDocx(g)});else await downloads.save({filename:\`\${ymd}_note.json\`,data:jsonBlob(noteJson(g,\`\${E.c.name}\${dd.kind}\`))})}
    else if(k.t==="letter"){const L=letterParse(dd.text);if(!L.subj)throw new Error("找不到函的「主旨：」");if(kind==="docx")await downloads.save({filename:nm+".docx",data:await letterDocx(L)});else await downloads.save({filename:\`\${ymd}_letter.json\`,data:jsonBlob(letterJson(L))})}
    else if(k.t==="notice"){const g=noticeParse(dd.text);if(!g.fields["開會事由"])throw new Error("找不到「開會事由：」");if(kind==="docx")await downloads.save({filename:nm+".docx",data:await noticeDocx(g)});else await downloads.save({filename:\`\${ymd}_meeting_notice.json\`,data:jsonBlob(noticeJson(g))})}
    else{const g=signParse(dd.text);if(kind==="docx")await downloads.save({filename:nm+".docx",data:await signDocx(g)});else{if(!g.secs.some(s=>s.name==="主旨"))throw new Error("找不到「主旨：」");await downloads.save({filename:\`\${ymd}_sign.json\`,data:jsonBlob(signJson(g))})}}
    toast(kind==="docx"?"已下載 Word":"已下載公文系統 JSON");
  }catch(e){const x=e&&e.code;toast(x==="declined"?"已取消下載":x==="rate_limited"?"已經有一個下載視窗開著，請先處理那個視窗":"產生檔案失敗："+((e&&e.message)||x||"未知錯誤"))}
  finally{btn.disabled=false}
}
function engOutPath(E){
  if(E.kind==="respond")return String(E.o.fStage||"");
  const f=planOf(E.c).find(x=>x.rows.includes(E.it));return f?f.path:"";
}

function stubSplit(E,amt){
  const c=E.c,tot=Math.round(Number(c.amount)||0);if(!tot||!amt)return null;
  const pays=(c.items||[]).filter(x=>x.type==="付款期"&&x.st!=="chg"&&x.amt>0).sort((x,y)=>String(x.date||"").localeCompare(String(y.date||"")));
  if(!pays.length)return null;
  let i=pays.findIndex(x=>E.it&&x.url&&x.url===E.it.url);
  if(i<0)i=pays.findIndex(x=>x.st!=="done"&&Math.round(x.amt)===amt);
  if(i<0)i=pays.findIndex(x=>x.st!=="done");
  if(i<0)return null;
  const fund=pays[i].fund||"";
  const prev=pays.slice(0,i).reduce((t,x)=>t+Math.round(x.amt),0);
  return prev+amt<=tot?{分批:{應付總額:tot,截至上次已付金額:prev,第幾次:i+1},fund}:{fund};
}
async function engSend(){
  const E=ENG;if(!E||E.busy)return;
  const A=[],miss=[];
  E.atts.forEach(a=>{
    const base={編號:a.編號,名稱:a.名稱};
    if(!a.how){miss.push(\`\${attLab(a.編號)}-\${a.名稱}：\${a.原因||"請自己附"}\`);return}
    if(a.動作==="整份")A.push({...base,動作:"整份",文件:a.文件==="RFP"?"RFP":"契約"});
    else if(a.動作==="截頁")A.push({...base,動作:"截頁",文件:a.文件==="RFP"?"RFP":"契約",標記:a.標記||[]});
    else if(a.動作==="合併")A.push({...base,動作:"合併",檔案:a.files});
    else if(a.動作==="交付文件")A.push({...base,動作:"交付文件",來文:{id:E.o.id,說明:E.o.file||""},關鍵字:a.關鍵字||a.名稱});
    else if(a.動作==="填表")A.push({...base,動作:"填表",書表鍵:a.form.key,書表檔案ID:a.form.id,ops:a.ops||[]});
    else if(a.動作==="新製作")A.push({...base,動作:"新製作",內容:a.內容||{}});
    else if(a.動作==="粘存單"){const p=a.粘存單||{},amt=Math.round(Number(String(p.金額??"").replace(/[^\\d.]/g,""))||0);A.push({...base,動作:"粘存單",粘存單:{所屬年度:String(+T.year-1911),用途說明:String(p.用途說明||""),金額:amt||null,...(()=>{const sp=stubSplit(E,amt)||{};return {...(sp.分批?{分批:sp.分批}:{}),科目:String(p.科目||"").trim()||sp.fund||""}})(),...payIn(E.c)}})}
  });
  const use=(E.docs[0]&&E.docs[0].kind||"公文").replace(/[\\\\\\x2F:*?"<>|]/g,"").slice(0,10);
  const job={版本:2,案件:E.c.name,案件連結:E.c.url,用途:use,輸出路徑:engOutPath(E),附件:A,缺件:miss};
  E.busy="send";E.err="";engProg("寫入調檔單…",0.5);
  try{
    const t=await readTab(ATT_TAB,"A1:J");
    if(t.head.indexOf("調檔單")<0)throw new Error("工作橋接表沒有「調檔」分頁：公務帳號的 Apps Script 要先更新到 v4。");
    const val={"申請時間":nowStr(),"案件":E.c.name,"案件連結":E.c.url,"用途":use,"輸出路徑":job.輸出路徑,"調檔單":JSON.stringify(job),"狀態":"待處理"};
    const n=t.len+1,row=t.head.map(h=>String(val[h]??""));
    await sheetWrite(\`\${ATT_TAB}!A\${n}:\${colL(t.head.length-1)}\${n}\`,[row]);
    E.jobLocal=attJob(val);ATTJOBS.unshift(E.jobLocal);attRender();
    E.jobAt=val["申請時間"];
  }catch(e){E.err=e&&e.code?sheetErrText(e):((e&&e.message)||"寫入失敗")}
  finally{E.busy="";E.phase="";engRender()}
}
$("dd-eng").addEventListener("input",e=>{if(ENG&&e.target.dataset.eng==="draft")ENG.draft=e.target.value});
$("dd-eng").addEventListener("click",e=>{
  if(!ENG)return;
  const dl=e.target.closest("[data-eng-dl]");if(dl){engDownload(dl.dataset.engDl,dl);return}
  const b=e.target.closest("[data-eng-act]");if(!b)return;
  if(b.dataset.engAct==="rerun"){ENG.err="";engRun()}
  else if(b.dataset.engAct==="send")engSend();
});





function signParse(text,unit){
  const out={unit:unit||"__UNIT__",date:\`\${+T.year-1911}年\${+T.month}月\${+T.day}日\`,attach:"",secs:[]};
  String(text||"").replace(/【請承辦人確認】[\\s\\S]*$/,"").split("\\n").map(s=>s.trim()).filter(Boolean).forEach(t=>{
    let m;
    if((m=t.match(/^附件[：:]\\s*(.*)$/))){out.attach=m[1];return}
    if(/^(簽|便簽)$/.test(t)||/^【/.test(t))return;
    if((m=t.match(/^(主旨|說明|擬辦)[：:]\\s*(.*)$/))){out.secs.push({name:m[1],text:m[2],items:[]});return}
    if(!out.secs.length)out.secs.push({name:"",text:"",items:[]});
    const s=out.secs[out.secs.length-1];
    if((m=t.match(/^([一二三四五六七八九十]+、)(.*)$/)))s.items.push({no:m[1],text:m[2],subs:[]});
    else if((m=t.match(/^([(（][一二三四五六七八九十]+[)）])(.*)$/))){if(!s.items.length)s.items.push({no:"",text:"",subs:[]});s.items[s.items.length-1].subs.push({no:m[1].replace("（","(").replace("）",")"),text:m[2]})}
    else if(s.items.length){const it=s.items[s.items.length-1];if(it.subs.length)it.subs[it.subs.length-1].text+=t;else it.text+=t}
    else s.text+=t;
  });
  return out;
}
async function signDocx(g){
  await loadScript(ZIP_LIB);
  const F='<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="標楷體" w:cs="Times New Roman"/>';
  const R=(t,sz)=>\`<w:r><w:rPr>\${F}<w:sz w:val="\${sz}"/><w:szCs w:val="\${sz}"/></w:rPr><w:t xml:space="preserve">\${esc(t)}</w:t></w:r>\`;
  const TAB=sz=>\`<w:r><w:rPr>\${F}<w:sz w:val="\${sz}"/></w:rPr><w:tab/></w:r>\`;
  const P=(runs,o={})=>\`<w:p><w:pPr>\${o.tab?\`<w:tabs><w:tab w:val="left" w:pos="\${o.tab}"/></w:tabs>\`:""}<w:spacing w:before="\${o.before||0}" w:after="\${o.after||0}" w:line="\${o.line||480}" w:lineRule="exact"/>\${o.left!=null?\`<w:ind w:left="\${o.left}" w:hanging="\${o.hang||0}"/>\`:""}<w:jc w:val="\${o.jc||"both"}"/></w:pPr>\${runs}</w:p>\`;
  const CH=320,body=[];
  body.push(P(R("檔　　號：",20),{left:5800,line:300}),P(R("保存年限：",20),{left:5800,line:300}));
  body.push(P(R("簽",42)+R(\`　於　\${g.unit}\`,24)+TAB(24)+R(\`日期：\${g.date}\`,24),{tab:5986,before:240,after:480,jc:"left"}));
  body.push(P(R("密等及解密條件或保密期限：",24),{line:360}));
  if(g.attach)body.push(P(R(\`附件：\${g.attach}\`,24),{line:360,left:720,hang:720,after:240}));
  g.secs.forEach(s=>{
    const w=s.name?s.name.length+1:0;
    if(s.name||s.text)body.push(P(R(s.name?\`\${s.name}：\${s.text}\`:s.text,32),{left:w*CH,hang:w*CH}));
    s.items.forEach(it=>{body.push(P(R(it.no+it.text,32),{left:3*CH,hang:2*CH}));it.subs.forEach(sb=>body.push(P(R(sb.no+sb.text,32),{left:5*CH,hang:2*CH})))});
  });
  const fr=x=>\`<w:r><w:rPr>\${F}<w:sz w:val="20"/></w:rPr>\${x}</w:r>\`;
  const fld=c=>fr('<w:fldChar w:fldCharType="begin"/>')+fr(\`<w:instrText xml:space="preserve"> \${c} </w:instrText>\`)+fr('<w:fldChar w:fldCharType="separate"/>')+fr("<w:t>1</w:t>")+fr('<w:fldChar w:fldCharType="end"/>');
  const W='xmlns:w="http:\\/\\/schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const footer=\`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr \${W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>\${R("第",20)}\${fld("PAGE")}\${R("頁，共",20)}\${fld("NUMPAGES")}\${R("頁",20)}</w:p></w:ftr>\`;
  const doc=\`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document \${W}><w:body>\${body.join("")}<w:sectPr><w:footerReference w:type="default" r:id="rId1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1417" w:bottom="1300" w:left="1417" w:header="720" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>\`;
  const z=new window.JSZip();
  z.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>');
  z.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file("word/_rels/document.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>');
  z.file("word/document.xml",doc);z.file("word/footer1.xml",footer);
  return z.generateAsync({type:"blob",compression:"DEFLATE",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}

const SIGN_TPL='<div class="A4Portrait" spellcheck="false" data-speed-pagesize="A4" data-speed-headerspacing="25" data-speed-footerspacing="20" data-speed-leftspacing="25" data-speed-rightspacing="25" data-speed-gutterlinespacing="12"><div class="HeaderEditor">    <div data-speed-left="15" data-speed-top="8" data-speed-width="62" data-speed-fontsize="14" data-speed-control="dropdownlist" data-speed-placeholder="(請輸入擬辦方式)" data-speed-datasource="Proposition" style="position:absolute;"></div><div data-speed-left="15" data-speed-top="14" data-speed-id="RefLaws" data-speed-width="80" data-speed-fontsize="12" style="position:absolute;"> </div><div data-speed-left="138" data-speed-top="7" data-speed-fontsize="10" data-speed-width="45" data-speed-datasource="ClassificationNumber" style="position:absolute;word-break:break-all;"><div data-speed-id="FileNumber" data-speed-label="檔　　號：" data-speed-foldernumber="true" data-speed-require="檔號" class="MarginLeft5for10pt" data-speed-width="45" data-speed-fontsize="10" data-speed-format="{1}/{2}" data-speed-control="ClassificationNumber" style="margin-bottom:0.5rem;"></div><div data-speed-id="RetentionPeriod" data-speed-label="保存年限：" data-speed-require="保存年限" class="MarginLeft5for10pt" data-speed-width="45" data-speed-fontsize="10" data-speed-control="ClassificationNumber"></div></div></div><div class="LeftEditor"><br></div><div class="ContentEditor"><div data-speed-id="FullNameHead" data-speed-top="30" data-speed-width="10" data-speed-fontsize="20" style="text-align: left; margin-bottom: 1.5rem; position: relative; margin-top: -10px;">簽</div><div data-speed-id="FullName" data-speed-left="15" data-speed-top="30" data-speed-width="70" data-speed-fontsize="14" data-speed-before="於　" style="text-align: left; margin-bottom: 0.5rem;position:absolute;">__UNIT__</div><div data-speed-id="PublishDocDate" data-speed-label="日期：" data-speed-left="140" data-speed-top="30" data-speed-width="70" class="MarginLeft3for12pt" data-speed-fontsize="12" style="position:absolute;margin-bottom:0.5rem;" data-speed-control="datepicker" data-speed-dateformat="{0}年{1}月{2}日" data-speed-today="true" data-speed-istwyear="true">　　年　　月　　日</div><div style="height: 10mm;" data-speed-id="" data-speed=""><br></div><div data-speed-id="ConditionOfEncryptionAndConfidentialDuration" data-speed-label="密等及解密條件或保密期限：" class="MarginLeft13for12pt" data-speed-control="ConditionOfEncryptionAndConfidentialDuration" data-speed-fontsize="12" style="margin-bottom: 0.5rem;"></div><div data-speed-id="Attachment" data-speed-label="附件：" data-speed-fontsize="12" contenteditable="true" class="MarginLeft3for12pt" style="word-break: break-all;margin-bottom: 0.5rem;text-align: justify;"></div><ul data-speed-id="paragraph" contenteditable="true"><li data-speed-paragraph="主旨：" data-speed-di="" data-speed-id="Subject" data-speed-fontsize="16" data-speed-require="主旨"><br></li><li data-speed-paragraph="說明：" data-speed-id="Explanation" data-speed-fontsize="16"><br></li><li><ul data-speed-level="1"><li class="item-1" data-speed-itemstyle="一、"><br></li><li class="item-1" data-speed-itemstyle="二、"><br></li></ul></li><li data-speed-paragraph="擬辦：" data-speed-id="Proposition" data-speed-fontsize="16"><br></li><li><ul data-speed-level="1"><li class="item-1" data-speed-itemstyle="一、"><br></li><li class="item-1" data-speed-itemstyle="二、"><br></li></ul></li></ul><div data-speed-fontsize="12" data-speed-id="UnitOfCounteraction" data-speed-label="（會辦單位）" class="absolutenoprint" data-speed-control="Counteraction" style="text-align:justify;margin-top: 1rem;"></div><div data-speed-id="ExecutionPositionLevel" data-speed-fontsize="10" data-speed-control="dropdownlist" data-speed-placeholder="(請選擇決行層級)" class="absolutenoprint" data-speed-datasource="ExecutionPositionLevel" style="text-align:justify;margin-top: 0.5rem"></div><div class="approved-box" style="display:none;" data-speed-approvalname="ApprovedBox01"></div></div><div class="RightEditor"><br></div><div class="FooterEditor"><div class="footer-inner"></div></div></div>';
function signJson(g){
  const h=s=>String(s??"").replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
  const [y,m,d]=(g.date.match(/\\d+/g)||[]).map(Number),dt=new Date(Date.UTC(y+1911,m-1,d));
  const WK=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],MO=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const js=\`\${WK[dt.getUTCDay()]} \${MO[dt.getUTCMonth()]} \${String(d).padStart(2,"0")} \${y+1911} 00:00:00 GMT+0800 (台北標準時間)\`;
  const items=list=>list.map(it=>\`<li class="item-1" data-speed-itemstyle="\${h(it.no)}">\${h(it.text)}<br></li>\`+(it.subs&&it.subs.length?\`<li class="item-1"><ul data-speed-level="2">\${it.subs.map(sb=>\`<li class="item-1" data-speed-itemstyle="\${h(sb.no)}">\${h(sb.text)}<br></li>\`).join("")}</ul></li>\`:"")).join("");
  const sec=n=>g.secs.find(s=>s.name===n)||{text:"",items:[]};
  const sj=sec("主旨"),ex=sec("說明"),pr=sec("擬辦");
  const EMPTY='<li><ul data-speed-level="1"><li class="item-1" data-speed-itemstyle="一、"><br></li><li class="item-1" data-speed-itemstyle="二、"><br></li></ul></li>';
  const page=SIGN_TPL
    .replace('data-speed-istwyear="true">　　年　　月　　日</div>',\`data-speed-istwyear="true" data-speed-value="\${js}">\${h(g.date)}</div>\`)
    .replace('>__UNIT__</div>',\`>\${h(g.unit)}</div>\`)
    .replace('text-align: justify;"></div><ul','text-align: justify;">'+h(g.attach)+'</div><ul')
    .replace('data-speed-require="主旨"><br></li>',\`data-speed-require="主旨">\${h(sj.text)}</li>\`)
    .replace('data-speed-id="Explanation" data-speed-fontsize="16"><br></li>'+EMPTY,\`data-speed-id="Explanation" data-speed-fontsize="16">\${ex.text?h(ex.text):"<br>"}</li><li><ul data-speed-level="1">\${items(ex.items)}</ul></li>\`)
    .replace('data-speed-id="Proposition" data-speed-fontsize="16"><br></li>'+EMPTY,\`data-speed-id="Proposition" data-speed-fontsize="16">\${pr.text?h(pr.text):"<br>"}</li>\${pr.items.length?\`<li><ul data-speed-level="1">\${items(pr.items)}</ul></li>\`:""}\`);

  const desc=[ex.text,...ex.items.flatMap(it=>[it.no+it.text,...(it.subs||[]).map(sb=>sb.no+sb.text)])].filter(Boolean).join("\\r\\n");
  return {Type:"Draft",Seq:1,TabSeq:1,MaxSeq:1,DocNumber:null,DraftNumber:"",PageContent:page,Template:null,TemplateId:"T000051001",TemplateName:"簽",
    IsElectricExchange:false,IsPublish:false,TabDisplay:"簽-簽1",ConfidentialityClass:"1",LevelofUrgency:1,Subject:sj.text,FY:String(+T.year-1911),FM:String(+T.month),SeqModify:false,SignatureSN:null,Opinion:"",FlowOpinion:null,
    Recipients:null,RecipientMerge:null,Counteraction:null,UpOrganCounteraction:[{Code:null,Unit:null}],PrintMode:"1",ExecutionPositionLevel:"2",SupervisingStyle:null,StyleKind:"1",SerialKind:null,PublishDate:"",QuoteDocType:null,IsRecipientPrefix:true,
    ClassificationNumber:"",FolderNumber:"",RetentionPeriod:"",DeclassifyCondition:null,DeclassifyDescription:null,ConfidentialityPeriod:null,Description:desc,RecipientsJson:null,Attaches:[],PublishDoc:null,PublishDocNumber:null,AttMerges:null,
    IsAttUploadToArea:"N",AttachToken:null,EndState:null,IsModified:false,History:null,ReciveNumber:null,Proposition:1,IsNewDraft:false,ExampleDraft:null,HasModified:true,DecisionDate:null,Suggestion:[]};
}

const NOTE_HEAD="<div class=\\"A4Portrait\\" spellcheck=\\"false\\" data-speed-pagesize=\\"A4\\" data-speed-headerspacing=\\"25\\" data-speed-footerspacing=\\"20\\" data-speed-leftspacing=\\"25\\" data-speed-rightspacing=\\"25\\" data-speed-gutterlinespacing=\\"12\\" style=\\"width: 793.7px;\\"><div class=\\"HeaderEditor\\" style=\\"height: 94.48px;\\"><div data-speed-left=\\"15\\" data-speed-top=\\"8\\" data-speed-width=\\"62\\" data-speed-fontsize=\\"14\\" data-speed-control=\\"dropdownlist\\" data-speed-placeholder=\\"(請輸入擬辦方式)\\" data-speed-datasource=\\"Proposition\\" style=\\"position: absolute; left: 7.14286%; top: 30.23px; font-size: 1.17rem; width: 234.33px;\\" data-speed=\\"\\" data-speed-value=\\"1\\"><label data-speed-control=\\"dropdownlist\\" class=\\"\\" style=\\"display: inline;\\">　　　　</label><span title=\\"\\" class=\\"k-widget k-dropdown\\" unselectable=\\"on\\" role=\\"listbox\\" aria-haspopup=\\"listbox\\" aria-expanded=\\"false\\" tabindex=\\"0\\" aria-owns=\\"c6f9782d-9503-4ee4-91e5-8ad37fb55b09_listbox\\" aria-controls=\\"c6f9782d-9503-4ee4-91e5-8ad37fb55b09_listbox\\" aria-live=\\"polite\\" aria-disabled=\\"false\\" aria-readonly=\\"false\\" aria-busy=\\"false\\" style=\\"display: none;\\" aria-activedescendant=\\"a06cbd3c-add5-48b1-88c1-35ff0b1f6628\\"><span unselectable=\\"on\\" class=\\"k-dropdown-wrap k-state-default\\"><span id=\\"a06cbd3c-add5-48b1-88c1-35ff0b1f6628\\" unselectable=\\"on\\" role=\\"option\\" aria-selected=\\"true\\" class=\\"k-input\\">(空白)</span><span role=\\"button\\" unselectable=\\"on\\" class=\\"k-select\\" aria-label=\\"select\\"><span class=\\"k-icon k-i-arrow-60-down\\"></span></span></span><div data-speed-control=\\"dropdownlist\\" style=\\"display: none;\\" data-role=\\"dropdownlist\\"></div></span></div><div data-speed-left=\\"15\\" data-speed-top=\\"14\\" data-speed-id=\\"RefLaws\\" data-speed-width=\\"80\\" data-speed-fontsize=\\"12\\" style=\\"position: absolute; left: 7.14286%; top: 52.91px; font-size: 1rem; width: 302.36px;\\" data-speed=\\"\\"></div><div data-speed-left=\\"138\\" data-speed-top=\\"7\\" data-speed-fontsize=\\"10\\" data-speed-width=\\"45\\" data-speed-datasource=\\"ClassificationNumber\\" style=\\"position: absolute; word-break: break-all; left: 65.7143%; top: 26.45px; font-size: 0.83rem; width: 170.07px;\\"><div data-speed-id=\\"FileNumber\\" data-speed-label=\\"檔　　號：\\" data-speed-foldernumber=\\"true\\" data-speed-require=\\"檔號\\" class=\\"MarginLeft5for10pt\\" data-speed-width=\\"45\\" data-speed-fontsize=\\"10\\" data-speed-format=\\"{1}/{2}\\" data-speed-control=\\"ClassificationNumber\\" style=\\"margin-bottom: 0.5rem; font-size: 0.83rem; width: 170.07px;\\" data-speed=\\"\\"></div><div data-speed-id=\\"RetentionPeriod\\" data-speed-label=\\"保存年限：\\" data-speed-require=\\"保存年限\\" class=\\"MarginLeft5for10pt\\" data-speed-width=\\"45\\" data-speed-fontsize=\\"10\\" data-speed-control=\\"ClassificationNumber\\" data-speed=\\"\\" style=\\"font-size: 0.83rem; width: 170.07px;\\"></div></div></div><div class=\\"LeftEditor\\" style=\\"width: 94.48px;\\"><br></div><div class=\\"ContentEditor\\" style=\\"width: 604.74px;\\"><div data-speed-id=\\"FullNameHead\\" data-speed-top=\\"30\\" data-speed-width=\\"20\\" data-speed-fontsize=\\"20\\" style=\\"text-align: left; margin-bottom: 1.5rem; position: relative; margin-top: -10px; font-size: 1.67rem; width: 75.59px; top: 18.89px;\\" data-speed=\\"\\">便簽</div><div data-speed-id=\\"FullName\\" data-speed-left=\\"25\\" data-speed-top=\\"30\\" data-speed-width=\\"70\\" data-speed-fontsize=\\"14\\" data-speed-before=\\"於　\\" style=\\"text-align: left; margin-bottom: 0.5rem; position: absolute; font-size: 1.17rem; width: 264.56px; top: 18.89px; left: 11%;\\" data-speed=\\"\\">__UNIT__</div><div data-speed-id=\\"PublishDocDate\\" data-speed-label=\\"日期：\\" data-speed-left=\\"140\\" data-speed-top=\\"30\\" data-speed-width=\\"70\\" class=\\"MarginLeft3for12pt\\" data-speed-fontsize=\\"12\\" style=\\"position: absolute; margin-bottom: 0.5rem; font-size: 1rem; width: 264.56px; top: 18.89px; left: 66%;\\" data-speed-control=\\"datepicker\\" data-speed-dateformat=\\"{0}年{1}月{2}日\\" data-speed-today=\\"true\\" data-speed-istwyear=\\"true\\" data-speed=\\"\\" data-speed-value=\\"{{JSDATE}}\\"><label for=\\"gss-ks-datepicker\\" style=\\"width: 90%;\\">{{DATE}}<button class=\\"icon icon-trash2 closebutton\\"></button></label><div style=\\"font-size: 1rem; display: none;\\"><span class=\\"k-widget k-datepicker\\" style=\\"\\"><span class=\\"k-picker-wrap k-state-default\\"><input data-speed-dateformat=\\"{0}年{1}月{2}日\\" data-role=\\"bestdatepicker\\" data-speed-control=\\"datepicker\\" data-is_tw_year=\\"true\\" data-val-date=\\"The field SpeedDateTime must be a date.\\" data-val-required=\\"SpeedDateTime 欄位是必要項。\\" type=\\"text\\" class=\\"k-input\\" role=\\"combobox\\" aria-expanded=\\"false\\" aria-haspopup=\\"grid\\" autocomplete=\\"off\\" aria-disabled=\\"false\\" aria-readonly=\\"false\\" placeholder=\\"YYY/MM/DD\\" hasbind=\\"true\\" aria-activedescendant=\\"ad32fd56-f9d0-4c8e-9d4a-ecff4f2ed5cc\\" style=\\"\\"><span unselectable=\\"on\\" class=\\"k-select\\" aria-label=\\"select\\" role=\\"button\\"><span class=\\"k-icon k-i-calendar\\"></span></span></span></span></div></div><div style=\\"height: 10mm;\\" data-speed-id=\\"\\" data-speed=\\"\\"><br></div><div data-speed-id=\\"ConditionOfEncryptionAndConfidentialDuration\\" data-speed-label=\\"密等及解密條件或保密期限：\\" class=\\"MarginLeft13for12pt\\" data-speed-control=\\"ConditionOfEncryptionAndConfidentialDuration\\" data-speed-fontsize=\\"12\\" style=\\"margin-bottom: 0.5rem; font-size: 1rem;\\" data-speed=\\"\\"></div>";
const NOTE_TAIL="<div data-speed-id=\\"Regards\\" style=\\"font-size: 1.33rem; margin-top: 1rem\\" contenteditable=\\"true\\" data-speed=\\"\\"><br></div><div data-speed-id=\\"FirstLevelUnit\\" style=\\"font-size: 1.33rem; margin-top: 0.7rem\\" contenteditable=\\"true\\" data-speed=\\"\\">   <br><br></div><div class=\\"approved-box\\" style=\\"display:none;\\" data-speed-approvalname=\\"ApprovedBox01\\"></div></div><div class=\\"RightEditor\\" style=\\"width: 94.48px;\\"><br></div><div class=\\"FooterEditor\\" style=\\"height: 75.59px;\\"><div class=\\"footer-inner\\"></div></div></div>";
const LETTER_HEAD="<div class=\\"A4Portrait\\" spellcheck=\\"false\\" data-speed-pagesize=\\"A4\\" data-speed-headerspacing=\\"25\\" data-speed-footerspacing=\\"20\\" data-speed-leftspacing=\\"25\\" data-speed-rightspacing=\\"25\\" data-speed-gutterlinespacing=\\"12\\" style=\\"width: 793.7px;\\"><div class=\\"HeaderEditor\\" style=\\"height: 94.48px;\\"><div data-speed-left=\\"15\\" data-speed-top=\\"8\\" data-speed-width=\\"62\\" data-speed-fontsize=\\"14\\" data-speed-control=\\"dropdownlist\\" data-speed-placeholder=\\"(請輸入擬辦方式)\\" data-speed-value=\\"3\\" data-speed-datasource=\\"Proposition\\" style=\\"position: absolute; left: 7.14286%; top: 30.23px; font-size: 1.17rem; width: 234.33px;\\" data-speed=\\"\\"><label data-speed-control=\\"dropdownlist\\" class=\\"\\" style=\\"display: inline;\\">以稿代簽</label><span title=\\"\\" class=\\"k-widget k-dropdown\\" unselectable=\\"on\\" role=\\"listbox\\" aria-haspopup=\\"listbox\\" aria-expanded=\\"false\\" tabindex=\\"0\\" aria-owns=\\"cc89bc45-b704-4c95-8b10-77aeecd9dfe6_listbox\\" aria-controls=\\"cc89bc45-b704-4c95-8b10-77aeecd9dfe6_listbox\\" aria-live=\\"polite\\" aria-disabled=\\"false\\" aria-readonly=\\"false\\" aria-busy=\\"false\\" style=\\"display: none;\\" aria-activedescendant=\\"e9fee3e7-4d90-4799-a59e-6bd67675575b\\"><span unselectable=\\"on\\" class=\\"k-dropdown-wrap k-state-default\\"><span id=\\"e9fee3e7-4d90-4799-a59e-6bd67675575b\\" unselectable=\\"on\\" role=\\"option\\" aria-selected=\\"true\\" class=\\"k-input\\">以稿代簽</span><span role=\\"button\\" unselectable=\\"on\\" class=\\"k-select\\" aria-label=\\"select\\"><span class=\\"k-icon k-i-arrow-60-down\\"></span></span></span><div data-speed-control=\\"dropdownlist\\" style=\\"display: none;\\" data-role=\\"dropdownlist\\"></div></span></div><div data-speed-left=\\"15\\" data-speed-top=\\"14\\" data-speed-id=\\"RefLaws\\" data-speed-width=\\"80\\" data-speed-fontsize=\\"12\\" style=\\"position: absolute; left: 7.14286%; top: 52.91px; font-size: 1rem; width: 302.36px;\\" data-speed=\\"\\"> </div><div data-speed-left=\\"138\\" data-speed-top=\\"7\\" data-speed-fontsize=\\"10\\" data-speed-width=\\"45\\" data-speed-datasource=\\"ClassificationNumber\\" style=\\"position: absolute; word-break: break-all; left: 65.7143%; top: 26.45px; font-size: 0.83rem; width: 170.07px;\\"><div data-speed-id=\\"FileNumber\\" data-speed-label=\\"檔　　號：\\" data-speed-foldernumber=\\"true\\" data-speed-require=\\"檔號\\" class=\\"MarginLeft5for10pt\\" data-speed-width=\\"45\\" data-speed-fontsize=\\"10\\" data-speed-format=\\"{1}/{2}\\" data-speed-control=\\"ClassificationNumber\\" style=\\"margin-bottom: 0.5rem; font-size: 0.83rem; width: 170.07px;\\" data-speed=\\"\\"></div><div data-speed-id=\\"RetentionPeriod\\" data-speed-label=\\"保存年限：\\" data-speed-require=\\"保存年限\\" class=\\"MarginLeft5for10pt\\" data-speed-width=\\"45\\" data-speed-fontsize=\\"10\\" data-speed-control=\\"ClassificationNumber\\" data-speed=\\"\\" style=\\"font-size: 0.83rem; width: 170.07px;\\"></div></div></div><div class=\\"LeftEditor\\" style=\\"width: 94.48px;\\"><br></div><div class=\\"ContentEditor\\" style=\\"width: 604.74px;\\"><div data-speed-left=\\"105\\" data-speed-top=\\"37\\" data-speed-width=\\"85\\" style=\\"position: absolute; width: 321.25px; top: 45.35px; left: 50%;\\"><div data-speed-id=\\"Address\\" data-speed-label=\\"地址：\\" data-speed-fontsize=\\"12\\" contenteditable=\\"true\\" class=\\"MarginLeft3for12pt\\" data-speed=\\"\\" style=\\"font-size: 1rem;\\">__ADDR__</div><div data-speed-id=\\"ContactInfo\\" data-speed-control=\\"ContactInfo\\" data-speed-fontsize=\\"12\\" data-speed-contactkeeponeitem=\\"true\\" data-speed-placeholder=\\"(新增聯絡人資訊)\\" style=\\"word-break: break-all; font-size: 1rem;\\" data-speed=\\"\\"><div data-speed-label=\\"聯絡人：\\" class=\\"MarginLeft4for12pt\\" data-speed=\\"\\">__WHO__</div><div data-speed-label=\\"電話：\\" class=\\"MarginLeft5for12pt\\" data-speed=\\"\\">__TEL__</div><div data-speed-label=\\"電子郵件：\\" class=\\"MarginLeft5for12pt\\" data-speed=\\"\\">__MAIL__</div></div></div><div data-speed-top=\\"25\\" data-speed-id=\\"FullName\\" data-speed-width=\\"160\\" data-speed-fontsize=\\"20\\" data-speed-after=\\"　函(稿)\\" style=\\"text-align: center; margin: auto; font-size: 1.67rem; width: 604.72px; top: 0px;\\" data-speed=\\"\\">__ORG__</div><div data-speed-id=\\"Recipient\\" class=\\"MarginLeft4for16pt\\" data-speed-top=\\"63\\" data-speed-width=\\"80\\" data-speed-fontsize=\\"16\\" data-speed-label=\\"受文者：\\" style=\\"margin-bottom: 0.5rem; font-size: 1.33rem; width: 302.36px; margin-top: 116.895px;\\" data-speed=\\"\\"></div><div data-speed-id=\\"PublishDocDate\\" data-speed-label=\\"發文日期：\\" data-speed-width=\\"60\\" class=\\"MarginLeft5for12pt\\" data-speed-fontsize=\\"12\\" style=\\"position: relative; margin-bottom: 0.5rem; font-size: 1rem; width: 226.77px;\\" data-speed=\\"\\">中華民國　　年　　月　　日</div><div data-speed-id=\\"PublishDocNumber\\" data-speed-label=\\"發文字號：\\" data-speed-width=\\"60\\" class=\\"MarginLeft5for12pt\\" data-speed-fontsize=\\"12\\" style=\\"margin-bottom: 0.5rem; font-size: 1rem; width: 226.77px;\\" data-speed=\\"\\">__DOCWORD__第　　　　　　號</div><div data-speed-id=\\"LevelofUrgency\\" data-speed-label=\\"速別：\\" class=\\"MarginLeft3for12pt\\" data-speed-require=\\"速別\\" data-speed-fontsize=\\"12\\" data-speed-control=\\"dropdownlist\\" data-speed-datasource=\\"LevelofUrgency\\" style=\\"margin-bottom: 0.5rem; font-size: 1rem;\\" data-speed-value=\\"1\\" data-speed=\\"\\"><label data-speed-control=\\"dropdownlist\\">普通件</label><div data-speed-control=\\"dropdownlist\\" style=\\"display:none\\"></div></div><div data-speed-id=\\"ConditionOfEncryptionAndConfidentialDuration\\" data-speed-label=\\"密等及解密條件或保密期限：\\" class=\\"MarginLeft13for12pt\\" data-speed-control=\\"ConditionOfEncryptionAndConfidentialDuration\\" data-speed-fontsize=\\"12\\" style=\\"margin-bottom: 0.5rem; font-size: 1rem;\\" data-speed=\\"\\"></div><div data-speed-id=\\"Attachment\\" data-speed-label=\\"附件：\\" data-speed-fontsize=\\"12\\" contenteditable=\\"true\\" class=\\"MarginLeft3for12pt\\" style=\\"word-break: break-all; margin-bottom: 0.5rem; text-align: justify; font-size: 1rem;\\" data-speed=\\"\\">{{ATT}}</div>";
const LETTER_TAIL="<div data-speed-splitpage=\\"true\\" data-speed-id=\\"OriginalRecipient\\" data-speed-label=\\"正本：\\" data-speed-require=\\"正本\\" class=\\"MarginLeft3for12pt\\" data-speed-fontsize=\\"12\\" data-speed-control=\\"Recipient\\" style=\\"text-align: justify; margin-top: 1.5rem; font-size: 1rem;\\" data-speed=\\"\\">{{ZB}}</div><div data-speed-splitpage=\\"true\\" data-speed-id=\\"CopyRecipient\\" data-speed-label=\\"副本：\\" class=\\"MarginLeft3for12pt\\" data-speed-fontsize=\\"12\\" data-speed-control=\\"Recipient\\" style=\\"text-align: justify; font-size: 1rem;\\" data-speed=\\"\\">{{FB}}</div><div data-speed-splitpage=\\"true\\" data-speed-id=\\"HandCopied\\" data-speed-label=\\"抄本：\\" class=\\"MarginLeft3for12pt\\" data-speed-fontsize=\\"12\\" data-speed-control=\\"Recipient\\" style=\\"text-align: justify; font-size: 1rem;\\" data-speed=\\"\\"></div><div data-speed-id=\\"Signature\\" data-speed-control=\\"Signature\\" data-speed-signaturetype=\\"2\\" data-speed-placeholder=\\"(請選擇署名)\\" data-speed-fontsize=\\"18\\" style=\\"margin-top: 2rem; font-size: 1.5rem;\\" data-speed=\\"\\">__HEAD__</div><div data-speed-fontsize=\\"12\\" data-speed-id=\\"UnitOfCounteraction\\" class=\\"absolutenoprint\\" data-speed-label=\\"（會辦單位）\\" data-speed-control=\\"Counteraction\\" style=\\"text-align: justify; margin-top: 1rem; font-size: 1rem;\\" data-speed=\\"\\"></div><div data-speed-id=\\"ExecutionPositionLevel\\" data-speed-fontsize=\\"10\\" data-speed-control=\\"dropdownlist\\" class=\\"absolutenoprint\\" data-speed-placeholder=\\"(請選擇決行層級)\\" data-speed-require=\\"決行層級\\" data-speed-datasource=\\"ExecutionPositionLevel\\" style=\\"text-align: justify; margin-top: 0.5rem; font-size: 0.83rem;\\" data-speed-value=\\"2\\" data-speed=\\"\\"><label data-speed-control=\\"dropdownlist\\" class=\\"\\" style=\\"display: inline;\\">第二層決行</label><span title=\\"\\" class=\\"k-widget k-dropdown\\" unselectable=\\"on\\" role=\\"listbox\\" aria-haspopup=\\"listbox\\" aria-expanded=\\"false\\" tabindex=\\"0\\" aria-owns=\\"bb2cfde5-f313-43d5-86f5-c1cc5b96c194_listbox\\" aria-controls=\\"bb2cfde5-f313-43d5-86f5-c1cc5b96c194_listbox\\" aria-live=\\"polite\\" aria-disabled=\\"false\\" aria-readonly=\\"false\\" aria-busy=\\"false\\" style=\\"display: none;\\" aria-activedescendant=\\"fcea7825-b40c-42b5-a09a-7294616f48f6\\"><span unselectable=\\"on\\" class=\\"k-dropdown-wrap k-state-default\\"><span id=\\"fcea7825-b40c-42b5-a09a-7294616f48f6\\" unselectable=\\"on\\" role=\\"option\\" aria-selected=\\"true\\" class=\\"k-input\\">第二層決行</span><span role=\\"button\\" unselectable=\\"on\\" class=\\"k-select\\" aria-label=\\"select\\"><span class=\\"k-icon k-i-arrow-60-down\\"></span></span></span><div data-speed-control=\\"dropdownlist\\" style=\\"display: none;\\" data-role=\\"dropdownlist\\"></div></span></div><div class=\\"approved-box\\" style=\\"display:none;\\" data-speed-approvalname=\\"ApprovedBox01\\"></div></div><div class=\\"RightEditor\\" style=\\"width: 94.48px;\\"><br></div><div class=\\"FooterEditor\\" style=\\"height: 75.59px;\\"><div class=\\"footer-inner\\"></div></div></div>";

const DX_F='<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="標楷體" w:cs="Times New Roman"/>';
const dxR=(t,sz)=>\`<w:r><w:rPr>\${DX_F}<w:sz w:val="\${sz}"/><w:szCs w:val="\${sz}"/></w:rPr><w:t xml:space="preserve">\${esc(t)}</w:t></w:r>\`;
const dxTab=sz=>\`<w:r><w:rPr>\${DX_F}<w:sz w:val="\${sz}"/></w:rPr><w:tab/></w:r>\`;
const dxP=(runs,o={})=>\`<w:p><w:pPr>\${o.tab?\`<w:tabs><w:tab w:val="left" w:pos="\${o.tab}"/></w:tabs>\`:""}<w:spacing w:before="\${o.before||0}" w:after="\${o.after||0}" w:line="\${o.line||480}" w:lineRule="exact"/>\${o.left!=null?\`<w:ind w:left="\${o.left}" w:hanging="\${o.hang||0}"/>\`:""}<w:jc w:val="\${o.jc||"both"}"/></w:pPr>\${runs}</w:p>\`;
async function dxPack(body){
  await loadScript(ZIP_LIB);
  const fr=x=>\`<w:r><w:rPr>\${DX_F}<w:sz w:val="20"/></w:rPr>\${x}</w:r>\`;
  const fld=c=>fr('<w:fldChar w:fldCharType="begin"/>')+fr(\`<w:instrText xml:space="preserve"> \${c} </w:instrText>\`)+fr('<w:fldChar w:fldCharType="separate"/>')+fr("<w:t>1</w:t>")+fr('<w:fldChar w:fldCharType="end"/>');
  const W='xmlns:w="http:\\/\\/schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const footer=\`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr \${W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>\${dxR("第",20)}\${fld("PAGE")}\${dxR("頁，共",20)}\${fld("NUMPAGES")}\${dxR("頁",20)}</w:p></w:ftr>\`;
  const doc=\`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document \${W}><w:body>\${body}<w:sectPr><w:footerReference w:type="default" r:id="rId1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1417" w:bottom="1300" w:left="1417" w:header="720" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>\`;
  const z=new window.JSZip();
  z.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>');
  z.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file("word/_rels/document.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>');
  z.file("word/document.xml",doc);z.file("word/footer1.xml",footer);
  return z.generateAsync({type:"blob",compression:"DEFLATE",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}

function noteGroup(text){const g=signParse(text),s=g.secs.find(x=>!x.name)||g.secs[0]||{text:"",items:[]};return {unit:g.unit,date:g.date,head:s.text,items:s.items}}
async function noteDocx(g){
  const CH=320,b=[dxP(dxR("檔　　號：",20),{left:5800,line:300}),dxP(dxR("保存年限：",20),{left:5800,line:300}),
    dxP(dxR("便簽",42)+dxR(\`　於　\${g.unit}\`,24)+dxTab(24)+dxR(\`日期：\${g.date}\`,24),{tab:5986,before:240,after:600,jc:"left"}),
    dxP(dxR("密等及解密條件或保密期限：",24),{line:300,after:600})];
  if(g.head)b.push(dxP(dxR(g.head,32)));
  g.items.forEach(it=>{b.push(dxP(dxR(it.no+it.text,32),{left:2*CH,hang:2*CH}));it.subs.forEach(sb=>b.push(dxP(dxR(sb.no+sb.text,32),{left:4*CH,hang:2*CH})))});
  return dxPack(b.join(""));
}
const hx=s=>String(s??"").replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
const jsDay=()=>{const d=new Date(TODAY+"T00:00:00Z");return \`\${JS_WK[d.getUTCDay()]} \${JS_MO[d.getUTCMonth()]} \${T.day} \${T.year} 00:00:00 GMT+0800 (台北標準時間)\`};
const itemsHx=list=>list.map(it=>\`<li class="item-1" data-speed-itemstyle="\${hx(it.no)}">\${hx(it.text)}<br></li>\`+(it.subs&&it.subs.length?\`<li class="item-1"><ul data-speed-level="2">\${it.subs.map(sb=>\`<li class="item-1" data-speed-itemstyle="\${hx(sb.no)}">\${hx(sb.text)}<br></li>\`).join("")}</ul></li>\`:"")).join("");
function noteJson(g,subj){
  const js=jsDay();
  const body=\`<ul data-speed-id="paragraph" contenteditable="true" class="speed-paragraph-disable-indent"><li data-speed-paragraph="" data-speed-di="" data-speed-id="Subject" data-speed-fontsize="16" data-speed-require="主旨" data-speed-subject-allow-enter="true" style="font-size: 1.33rem;">\${g.head?hx(g.head):"<br>"}</li><li><ul data-speed-level="1">\${itemsHx(g.items)}</ul></li></ul>\`;
  return {Type:"Draft",Seq:1,TabSeq:1,MaxSeq:1,DocNumber:"",DraftNumber:"",PageContent:NOTE_HEAD.replace("{{DATE}}",hx(g.date)).replace("{{JSDATE}}",js)+body+NOTE_TAIL,
    Template:SIGN_TPL,TemplateId:"T000051002",TemplateName:"便簽",IsElectricExchange:false,IsPublish:false,TabDisplay:"便簽-簽1",ConfidentialityClass:"1",LevelofUrgency:1,Subject:g.head||subj,
    FY:"",FM:"",SeqModify:false,SignatureSN:null,Opinion:"",FlowOpinion:null,Recipients:[],RecipientMerge:null,Counteraction:null,UpOrganCounteraction:[],PrintMode:"1",ExecutionPositionLevel:2,
    SupervisingStyle:"",StyleKind:"1",SerialKind:" ",PublishDate:js,QuoteDocType:"",IsRecipientPrefix:true,PublishDoc:null,PublishDocNumber:null,Proposition:1,Suggestion:[],Description:"",Attaches:[],
    DeclassifyCondition:null,ConfidentialityPeriod:null,DeclassifyDescription:null,ReferenceLaws:""};
}

function letterParse(text){
  const L={att:"",subj:"",items:[],zb:"",fb:""};let cur="";
  String(text||"").split("\\n").map(s=>s.trim()).filter(Boolean).forEach(t=>{
    let m;
    if(/函\\s*[（(]稿[）)]/.test(t)||/^【/.test(t))return;
    if((m=t.match(/^附件[：:]\\s*(.*)$/))){L.att=m[1];cur="";return}
    if((m=t.match(/^主旨[：:]\\s*(.*)$/))){L.subj=m[1];cur="subj";return}
    if(/^說明[：:]\\s*$/.test(t)){cur="items";return}
    if((m=t.match(/^正本[：:]\\s*(.*)$/))){L.zb=m[1];cur="";return}
    if((m=t.match(/^副本[：:]\\s*(.*)$/))){L.fb=m[1];cur="";return}
    if((m=t.match(/^([一二三四五六七八九十]+、)(.*)$/))){L.items.push({no:m[1],text:m[2],subs:[]});cur="items";return}
    if((m=t.match(/^([(（][一二三四五六七八九十]+[)）])(.*)$/))){if(!L.items.length)L.items.push({no:"",text:"",subs:[]});L.items[L.items.length-1].subs.push({no:m[1].replace("（","(").replace("）",")"),text:m[2]});return}
    if(cur==="subj")L.subj+=t;
    else if(L.items.length){const it=L.items[L.items.length-1];if(it.subs.length)it.subs[it.subs.length-1].text+=t;else it.text+=t}
  });
  return L;
}
const LETTER_ORG=(()=>{const g=re=>{const m=LETTER_HEAD.match(re);return m?m[1].trim():""};return {addr:g(/data-speed-id="Address"[^>]*>([^<]*)</),who:g(/data-speed-label="聯絡人："[^>]*>([^<]*)</),tel:g(/data-speed-label="電話："[^>]*>([^<]*)</),mail:g(/data-speed-label="電子郵件："[^>]*>([^<]*)</),no:g(/data-speed-id="PublishDocNumber"[^>]*>([^<]*)</),sign:(LETTER_TAIL.match(/data-speed-id="Signature"[^>]*>([^<]*)</)||["",""])[1]}})();
async function letterDocx(L){
  const CH=320,sm={line:360,jc:"left"},gap=dxP("",{line:240}),O=LETTER_ORG,b=[];
  b.push(dxP(dxR("檔　　號：",20),{left:6200,line:300}),dxP(dxR("保存年限：",20),{left:6200,line:300}));
  b.push(dxP(dxR("__ORG__　函（稿）",40),{line:640,before:240,after:120,jc:"center"}));
  [\`地址：\${O.addr}\`,\`聯絡人：\${O.who}\`,\`電話：\${O.tel}\`,\`電子郵件：\${O.mail}\`].forEach(t=>b.push(dxP(dxR(t,24),{left:4600,...sm})));
  b.push(gap,dxP(dxR("受文者：",32)));
  ["發文日期：中華民國　　年　　月　　日",\`發文字號：\${O.no}\`,"速別：普通件","密等及解密條件或保密期限：",\`附件：\${L.att}\`].forEach(t=>b.push(dxP(dxR(t,24),{left:3*CH,hang:3*CH,...sm})));
  b.push(gap,dxP(dxR(\`主旨：\${L.subj}\`,32),{left:3*CH,hang:3*CH}),dxP(dxR("說明：",32)));
  L.items.forEach(it=>{b.push(dxP(dxR(it.no+it.text,32),{left:3*CH,hang:2*CH}));it.subs.forEach(sb=>b.push(dxP(dxR(sb.no+sb.text,32),{left:5*CH,hang:2*CH})))});
  b.push(gap,dxP(dxR(\`正本：\${L.zb}\`,24),{left:720,hang:720,...sm}),dxP(dxR(\`副本：\${L.fb}\`,24),{left:720,hang:720,...sm}),gap);
  b.push(dxP(dxR(O.sign,36),{line:600,before:240,jc:"left"}));
  return dxPack(b.join(""));
}
function letterJson(L){
  const body=\`<ul data-speed-id="paragraph" contenteditable="true"><li data-speed-paragraph="主旨：" data-speed-di="" data-speed-id="Subject" data-speed-require="主旨" data-speed-fontsize="16" style="font-size: 1.33rem;">\${hx(L.subj)}<br></li><li data-speed-paragraph="說明：" data-speed-fontsize="16" data-speed-id="Explanation" style="font-size: 1.33rem;"><br></li><li><ul data-speed-level="1">\${itemsHx(L.items)}</ul></li></ul>\`;
  const desc=L.items.flatMap(it=>[it.no+it.text,...it.subs.map(sb=>sb.no+sb.text)]).join("\\r\\n");
  return {Type:"Draft",Seq:1,TabSeq:1,MaxSeq:1,DocNumber:null,DraftNumber:"",PageContent:LETTER_HEAD.replace("{{ATT}}",hx(L.att))+body+LETTER_TAIL.replace("{{ZB}}",hx(L.zb)).replace("{{FB}}",hx(L.fb)),
    Template:null,TemplateId:"T000021001",TemplateName:"函",IsElectricExchange:true,IsPublish:true,TabDisplay:"函-稿1",ConfidentialityClass:"1",LevelofUrgency:1,Subject:L.subj,
    FY:String(+T.year-1911),FM:T.month,SeqModify:false,SignatureSN:"44",Opinion:"",FlowOpinion:null,Recipients:[],RecipientMerge:null,Counteraction:null,UpOrganCounteraction:[{Code:null,Unit:null}],
    PrintMode:"1",ExecutionPositionLevel:"2",SupervisingStyle:null,StyleKind:"1",SerialKind:null,PublishDate:"",QuoteDocType:null,IsRecipientPrefix:true,CK:null,IdentityKey:null,ClassificationNumber:"",FolderNumber:null,
    RetentionPeriod:"",DeclassifyCondition:null,DeclassifyDescription:null,ConfidentialityPeriod:null,Description:desc,RecipientsJson:null,Attaches:[],PublishDoc:"__DOCWORD__".replace(/字$/,""),PublishDocNumber:null,
    AttMerges:null,guid:null,IsAttUploadToArea:"N",AttachToken:null,EndState:null,CloseCaseDepartmentId:null,CloseCaseDepartmentName:null,IsModified:false,History:null,ReciveNumber:null,Proposition:3,IsNewDraft:false,
    ExampleDraft:null,HasModified:true,DecisionDate:null,Key:null,Suggestion:[]};
}

const NOTICE_LABELS=["受文者","發文日期","發文字號","速別","密等及解密條件或保密期限","附件","開會事由","開會時間","開會地點","主持人","聯絡人及電話","出席者","列席者","副本","備註"];
function noticeParse(t){
  const g={title:"__ORG__ 開會通知單(稿)",fields:{},order:[],notes:[]};let cur=null;
  String(t||"").replace(/【請承辦人確認】[\\s\\S]*$/,"").split("\\n").map(s=>s.trim()).filter(Boolean).forEach(l=>{
    if(/^【/.test(l))return;
    if(/開會通知單/.test(l)&&!/[：:]/.test(l)){g.title=l;return}
    const m=l.match(/^([^：:]{2,16})[：:]\\s*(.*)$/),k=m&&m[1].replace(/\\s/g,"").replace("發文文號","發文字號");
    if(k&&NOTICE_LABELS.includes(k)){cur=k;if(!g.order.includes(k))g.order.push(k);if(k==="備註"){if(m[2])g.notes.push(m[2])}else g.fields[k]=m[2];return}
    if(cur==="備註"){if(/^[一二三四五六七八九十]+、/.test(l)||!g.notes.length)g.notes.push(l);else g.notes[g.notes.length-1]+=l;return}
    if(cur)g.fields[cur]=(g.fields[cur]||"")+l;
  });
  NOTICE_LABELS.forEach(k=>{if(!g.order.includes(k)&&k!=="發文字號")g.order.push(k)});
  return g;
}
async function noticeDocx(g){
  await loadScript(ZIP_LIB);
  const F='<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="標楷體" w:cs="Times New Roman"/>';
  const R=(t,sz)=>\`<w:r><w:rPr>\${F}<w:sz w:val="\${sz}"/><w:szCs w:val="\${sz}"/></w:rPr><w:t xml:space="preserve">\${esc(t)}</w:t></w:r>\`;
  const P=(runs,o={})=>\`<w:p><w:pPr><w:spacing w:before="\${o.before||0}" w:after="\${o.after||0}" w:line="\${o.line||480}" w:lineRule="exact"/>\${o.left!=null?\`<w:ind w:left="\${o.left}" w:hanging="\${o.hang||0}"/>\`:""}<w:jc w:val="\${o.jc||"both"}"/></w:pPr>\${runs}</w:p>\`;
  const small=new Set(["受文者","發文日期","發文字號","速別","密等及解密條件或保密期限","附件"]),body=[];
  body.push(P(R("以稿代簽",20),{line:300,jc:"left"}),P(R("檔　　號：",20),{left:5800,line:300}),P(R("保存年限：",20),{left:5800,line:300}));
  body.push(P(R(g.title.replace(/\\s+/g,"　"),40),{jc:"center",before:240,after:360,line:600}));
  g.order.forEach(k=>{
    if(k==="備註"){body.push(P(R("備註：",32),{left:0}));g.notes.forEach(n=>body.push(P(R(n,32),{left:3*320,hang:2*320})));return}
    const v=g.fields[k]||"",sz=small.has(k)?24:32,ch=sz*10;
    body.push(P(R(\`\${k}：\${v}\`,sz),{left:(k.length+1)*ch,hang:(k.length+1)*ch,line:small.has(k)?360:480}));
  });
  const W='xmlns:w="http:\\/\\/schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const doc=\`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document \${W}><w:body>\${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1417" w:bottom="1300" w:left="1417" w:header="720" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>\`;
  const z=new window.JSZip();
  z.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file("word/document.xml",doc);
  return z.generateAsync({type:"blob",compression:"DEFLATE",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}

const NOTICE_TPL="<div class=\\"A4Portrait\\" spellcheck=\\"false\\" data-speed-pagesize=\\"A4\\" data-speed-headerspacing=\\"25\\" data-speed-footerspacing=\\"20\\" data-speed-leftspacing=\\"25\\" data-speed-rightspacing=\\"25\\" data-speed-gutterlinespacing=\\"12\\" style=\\"width: 793.7px;\\"><div class=\\"HeaderEditor\\" style=\\"height: 94.48px;\\"><div data-speed-left=\\"15\\" data-speed-top=\\"8\\" data-speed-width=\\"62\\" data-speed-fontsize=\\"14\\" data-speed-control=\\"dropdownlist\\" data-speed-placeholder=\\"(請輸入擬辦方式)\\" data-speed-value=\\"\\" data-speed-datasource=\\"Proposition\\" style=\\"position: absolute; left: 7.14286%; top: 30.23px; font-size: 1.17rem; width: 234.33px;\\" data-speed=\\"\\"><label data-speed-control=\\"dropdownlist\\" class=\\"noprint\\">(請輸入擬辦方式)</label><div data-speed-control=\\"dropdownlist\\" style=\\"display:none\\"></div></div><div data-speed-left=\\"15\\" data-speed-top=\\"14\\" data-speed-id=\\"RefLaws\\" data-speed-width=\\"80\\" data-speed-fontsize=\\"12\\" style=\\"position: absolute; left: 7.14286%; top: 52.91px; font-size: 1rem; width: 302.36px;\\" data-speed=\\"\\"> </div><div data-speed-left=\\"138\\" data-speed-top=\\"7\\" data-speed-fontsize=\\"10\\" data-speed-width=\\"45\\" data-speed-datasource=\\"ClassificationNumber\\" style=\\"position: absolute; word-break: break-all; left: 65.7143%; top: 26.45px; font-size: 0.83rem; width: 170.07px;\\"><div data-speed-id=\\"FileNumber\\" data-speed-label=\\"檔　　號：\\" data-speed-foldernumber=\\"true\\" data-speed-require=\\"檔號\\" class=\\"MarginLeft5for10pt\\" data-speed-width=\\"45\\" data-speed-fontsize=\\"10\\" data-speed-format=\\"{1}/{2}\\" data-speed-control=\\"ClassificationNumber\\" style=\\"margin-bottom: 0.5rem; font-size: 0.83rem; width: 170.07px;\\" data-speed=\\"\\"></div><div data-speed-id=\\"RetentionPeriod\\" data-speed-label=\\"保存年限：\\" data-speed-require=\\"保存年限\\" class=\\"MarginLeft5for10pt\\" data-speed-width=\\"45\\" data-speed-fontsize=\\"10\\" data-speed-control=\\"ClassificationNumber\\" data-speed=\\"\\" style=\\"font-size: 0.83rem; width: 170.07px;\\"></div></div></div><div class=\\"LeftEditor\\" style=\\"width: 94.48px;\\"><br></div><div class=\\"ContentEditor\\" style=\\"width: 604.74px;\\"><div data-speed-id=\\"FullName\\" data-speed-after=\\"　開會通知單(稿)\\" data-speed-top=\\"25\\" data-speed-width=\\"160\\" data-speed-fontsize=\\"20\\" style=\\"text-align: center; margin: auto; font-size: 1.67rem; width: 604.72px; top: 0px;\\" data-speed=\\"\\">__ORG__</div><div data-speed-id=\\"Recipient\\" class=\\"MarginLeft4for16pt\\" data-speed-top=\\"45\\" data-speed-width=\\"77\\" data-speed-fontsize=\\"16\\" data-speed-label=\\"受文者：\\" style=\\"margin-bottom: 1.5rem; font-size: 1.33rem; width: 291.02px; margin-top: 48.865px;\\" data-speed=\\"\\">{{受文者}}</div>   <div data-speed-id=\\"PublishDocDate\\" data-speed-label=\\"發文日期：\\" data-speed-width=\\"60\\" class=\\"MarginLeft5for12pt\\" data-speed-fontsize=\\"12\\" style=\\"position: relative; margin-bottom: 0.5rem; font-size: 1rem; width: 226.77px;\\" data-speed=\\"\\">中華民國　　年　　月　　日</div><div data-speed-id=\\"PublishDocNumber\\" data-speed-label=\\"發文字號：\\" class=\\"MarginLeft5for12pt\\" data-speed-fontsize=\\"12\\" style=\\"margin-bottom: 0.5rem; font-size: 1rem;\\" data-speed=\\"\\">{{發文字號}}</div><div data-speed-id=\\"LevelofUrgency\\" data-speed-label=\\"速別：\\" class=\\"MarginLeft3for12pt\\" data-speed-require=\\"速別\\" data-speed-fontsize=\\"12\\" data-speed-control=\\"dropdownlist\\" data-speed-datasource=\\"LevelofUrgency\\" style=\\"margin-bottom: 0.5rem; font-size: 1rem;\\" data-speed-value=\\"1\\" data-speed=\\"\\"><label data-speed-control=\\"dropdownlist\\">普通件</label><div data-speed-control=\\"dropdownlist\\" style=\\"display:none\\"></div></div><div data-speed-id=\\"ConditionOfEncryptionAndConfidentialDuration\\" data-speed-label=\\"密等及解密條件或保密期限：\\" class=\\"MarginLeft13for12pt\\" data-speed-control=\\"ConditionOfEncryptionAndConfidentialDuration\\" data-speed-fontsize=\\"12\\" style=\\"margin-bottom: 0.5rem; font-size: 1rem;\\" data-speed=\\"\\"></div><div data-speed-id=\\"Attachment\\" data-speed-label=\\"附件：\\" data-speed-fontsize=\\"12\\" contenteditable=\\"true\\" class=\\"MarginLeft3for12pt\\" style=\\"word-break: break-all; margin-bottom: 1.5rem; font-size: 1rem;\\" data-speed=\\"\\">{{附件}}</div><div data-speed-id=\\"Subject\\" contenteditable=\\"true\\" data-speed-label=\\"開會事由：\\" class=\\"MarginLeft5for16pt\\" data-speed-require=\\"開會事由\\" data-speed-fontsize=\\"16\\" style=\\"margin-bottom: 0.5rem; font-size: 1.33rem;\\" data-speed-splitpage=\\"true\\" data-speed=\\"\\">{{開會事由}}</div><div data-speed-id=\\"MeetingTime\\" data-speed-label=\\"開會時間：\\" class=\\"MarginLeft5for16pt\\" data-speed-require=\\"開會時間\\" data-speed-fontsize=\\"16\\" style=\\"position: relative; margin-bottom: 0.5rem; font-size: 1.33rem;\\" data-speed-control=\\"datetimepicker\\" data-speed-dateformat=\\"{0}年{1}月{2}日\\" data-speed-interval=\\"10\\" data-speed-istwyear=\\"true\\" data-speed-showweek=\\"true\\" data-speed-value=\\"{{MTV}}\\" data-speed=\\"\\"><label for=\\"gss-ks-datepicker\\" style=\\"width:90%\\">{{開會時間}}<button class=\\"icon icon-trash2 closebutton\\"></button></label><div style=\\"display:none;font-size:1rem;\\"><input data-speed-dateformat=\\"{0}年{1}月{2}日\\" data-role=\\"datetimepicker\\" data-speed-control=\\"datetimepicker\\" data-is_tw_year=\\"true\\" data-speed-showweek=\\"true\\" data-interval=\\"10\\" data-val-date=\\"The field SpeedDateTime must be a date.\\" data-val-required=\\"SpeedDateTime 欄位是必要項。\\"></div></div><div data-speed-id=\\"MeetingArea\\" data-speed-label=\\"開會地點：\\" class=\\"MarginLeft5for16pt\\" data-speed-require=\\"開會地點\\" contenteditable=\\"true\\" data-speed-fontsize=\\"16\\" style=\\"margin-bottom: 0.5rem; font-size: 1.33rem;\\" data-speed=\\"\\">{{開會地點}}</div><div data-speed-id=\\"Moderator\\" data-speed-label=\\"主持人：\\" data-speed-require=\\"主持人\\" class=\\"MarginLeft4for16pt\\" data-speed-fontsize=\\"16\\" data-speed-control=\\"Recipient\\" style=\\"margin-bottom: 0.5rem; font-size: 1.33rem;\\" data-speed=\\"\\">{{主持人}}</div><div data-speed-id=\\"Contact\\" data-speed-label=\\"聯絡人及電話：\\" contenteditable=\\"true\\" data-speed-fontsize=\\"16\\" class=\\"MarginLeft7for16pt\\" style=\\"margin-bottom: 0.5rem; font-size: 1.33rem;\\" data-speed=\\"\\">{{聯絡人及電話}}</div><div data-speed-splitpage=\\"true\\" data-speed-id=\\"Attendant\\" data-speed-label=\\"出席者：\\" class=\\"MarginLeft4for12pt\\" data-speed-require=\\"出席者\\" data-speed-fontsize=\\"12\\" style=\\"margin-top: 1rem; margin-bottom: 0.3rem; font-size: 1rem;\\" data-speed-control=\\"Recipient\\" data-speed=\\"\\">{{出席者}}</div><div data-speed-splitpage=\\"true\\" data-speed-id=\\"Guest\\" data-speed-label=\\"列席者：\\" class=\\"MarginLeft4for12pt\\" data-speed-fontsize=\\"12\\" style=\\"margin-bottom: 0.3rem; font-size: 1rem;\\" data-speed-control=\\"Recipient\\" data-speed=\\"\\">{{列席者}}</div><div data-speed-splitpage=\\"true\\" data-speed-id=\\"CopyRecipient\\" data-speed-label=\\"副本：\\" class=\\"MarginLeft3for12pt\\" data-speed-fontsize=\\"12\\" style=\\"margin-bottom: 0.3rem; font-size: 1rem;\\" data-speed-control=\\"Recipient\\" data-speed=\\"\\">{{副本}}</div><ul data-speed-id=\\"paragraph\\" contenteditable=\\"true\\"><li data-speed-paragraph=\\"備註：\\" data-speed-id=\\"Remark\\" data-speed-fontsize=\\"16\\" style=\\"margin-top: 0.5rem; font-size: 1.33rem;\\"><br></li><li><ul data-speed-level=\\"1\\">{{備註}}</ul></li></ul><div data-speed-id=\\"Signature\\" data-speed-control=\\"Signature\\" data-speed-signaturetype=\\"1\\" data-speed-placeholder=\\"(請選擇署名)\\" data-speed-fontsize=\\"18\\" style=\\"margin-top: 1em; font-size: 1.5rem;\\" data-speed=\\"\\">（條戳）</div><div data-speed-fontsize=\\"12\\" data-speed-id=\\"UnitOfCounteraction\\" data-speed-label=\\"（會辦單位）\\" class=\\"absolutenoprint\\" data-speed-control=\\"Counteraction\\" style=\\"text-align: justify; margin-top: 1rem; font-size: 1rem;\\" data-speed=\\"\\"></div><div data-speed-id=\\"ExecutionPositionLevel\\" data-speed-fontsize=\\"10\\" data-speed-control=\\"dropdownlist\\" data-speed-required=\\"決行層級\\" data-speed-placeholder=\\"(請選擇決行層級)\\" class=\\"absolutenoprint\\" data-speed-datasource=\\"ExecutionPositionLevel\\" style=\\"text-align: justify; margin-top: 0.5rem; font-size: 0.83rem;\\" data-speed-value=\\"2\\" data-speed=\\"\\"><label data-speed-control=\\"dropdownlist\\" class=\\"\\" style=\\"display: inline;\\">第二層決行</label><span title=\\"\\" class=\\"k-widget k-dropdown\\" unselectable=\\"on\\" role=\\"listbox\\" aria-haspopup=\\"listbox\\" aria-expanded=\\"false\\" tabindex=\\"0\\" aria-owns=\\"f0ba91fe-322c-4ba5-a21f-e00a7a176399_listbox\\" aria-controls=\\"f0ba91fe-322c-4ba5-a21f-e00a7a176399_listbox\\" aria-live=\\"polite\\" aria-disabled=\\"false\\" aria-readonly=\\"false\\" aria-busy=\\"false\\" style=\\"display: none;\\" aria-activedescendant=\\"ce3d0dc3-e679-4d5d-81f3-07a17e88a95f\\"><span unselectable=\\"on\\" class=\\"k-dropdown-wrap k-state-default\\"><span id=\\"ce3d0dc3-e679-4d5d-81f3-07a17e88a95f\\" unselectable=\\"on\\" role=\\"option\\" aria-selected=\\"true\\" class=\\"k-input\\">第二層決行</span><span role=\\"button\\" unselectable=\\"on\\" class=\\"k-select\\" aria-label=\\"select\\"><span class=\\"k-icon k-i-arrow-60-down\\"></span></span></span><div data-speed-control=\\"dropdownlist\\" style=\\"display: none;\\" data-role=\\"dropdownlist\\"></div></span></div><div class=\\"approved-box\\" style=\\"display:none;\\" data-speed-approvalname=\\"ApprovedBox01\\"></div></div><div class=\\"RightEditor\\" style=\\"width: 94.48px;\\"><br></div><div class=\\"FooterEditor\\" style=\\"height: 75.59px;\\"><div class=\\"footer-inner\\"></div></div></div>";
const JS_WK=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],JS_MO=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function mtvOf(t){
  const m=String(t||"").match(/(\\d{2,3})\\s*年\\s*(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日/);if(!m)return "";
  const y=+m[1]+1911,mo=+m[2],d=+m[3],tm=String(t).slice(m.index+m[0].length).match(/(上午|下午|中午)?\\s*(\\d{1,2})\\s*時(?:\\s*(\\d{1,2})\\s*分)?/);
  let hh=tm?+tm[2]:0;if(tm&&tm[1]==="下午"&&hh<12)hh+=12;const mi=tm&&tm[3]?+tm[3]:0;
  return \`\${JS_WK[new Date(Date.UTC(y,mo-1,d)).getUTCDay()]} \${JS_MO[mo-1]} \${pad2(d)} \${y} \${pad2(hh)}:\${pad2(mi)}:00 GMT+0800 (台北標準時間)\`;
}
function noticePage(g){
  const h=s=>String(s??"").replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
  const v=k=>h(String(g.fields[k]||"").trim()),no=v("發文字號");
  const notes=g.notes.map(n=>{const m=n.match(/^([一二三四五六七八九十]+、)(.*)$/);return \`<li class="item-1" data-speed-itemstyle="\${h(m?m[1]:"")}">\${h(m?m[2]:n)}<br></li>\`}).join("")||'<li class="item-1" data-speed-itemstyle="一、"><br></li>';
  const rep={受文者:v("受文者"),發文字號:no&&!/○/.test(no)?no:"__DOCWORD__第　　　　　　號",附件:v("附件"),開會事由:v("開會事由"),MTV:mtvOf(g.fields["開會時間"]),開會時間:v("開會時間"),開會地點:v("開會地點"),主持人:v("主持人"),聯絡人及電話:v("聯絡人及電話"),出席者:v("出席者"),列席者:v("列席者"),副本:v("副本"),備註:notes};
  return NOTICE_TPL.replace(/\\{\\{([^}]+)\\}\\}/g,(_,k)=>rep[k]??"");
}

const NOTICE_UNITS={};
function noticeRecips(g){
  const out=[];
  String(g.fields["出席者"]||"").split(/[、,，]/).map(s=>s.trim()).filter(Boolean).forEach(n=>{
    const k=Object.keys(NOTICE_UNITS).find(u=>n.replace(/^(本部|__ORG__)/,"")===u);if(!k)return;
    out.push({GroupMembers:[],GroupCount:0,RecipientsJson:null,OrderNo:out.length+1,Code:NOTICE_UNITS[k][0],OutKind:4,Type:"U",Name:n,ElectricOrganName:k,ElectricOrganCode:NOTICE_UNITS[k][1],DefaultOutType:"U1",OutTypes:['["E","P","C","C2","U1"]'],IncludeAttch:true,ZipCode:null,Address:null,Email:null,Display:"true",Split:"false",UserId:null});
  });
  return out;
}
function noticeJson(g){
  return {Type:"Draft",Seq:1,TabSeq:1,MaxSeq:1,DocNumber:null,DraftNumber:"",PageContent:noticePage(g),Template:null,TemplateId:"T000041001",TemplateName:"開會通知單",
    IsElectricExchange:true,IsPublish:true,TabDisplay:"開會通知單-稿1",ConfidentialityClass:"1",LevelofUrgency:1,Subject:String(g.fields["開會事由"]||"").trim(),FY:String(+T.year-1911),FM:String(+T.month),SeqModify:false,SignatureSN:"8",Opinion:"",FlowOpinion:null,
    Recipients:noticeRecips(g),RecipientMerge:null,Counteraction:null,UpOrganCounteraction:[{Code:null,Unit:null}],PrintMode:"1",ExecutionPositionLevel:"2",SupervisingStyle:null,StyleKind:"1",SerialKind:null,PublishDate:"",QuoteDocType:null,IsRecipientPrefix:true,
    ClassificationNumber:"",FolderNumber:"",RetentionPeriod:"",DeclassifyCondition:null,DeclassifyDescription:null,ConfidentialityPeriod:null,Description:"",RecipientsJson:null,Attaches:[],PublishDoc:"__DOCWORD__".replace(/字$/,""),PublishDocNumber:null,AttMerges:null,
    IsAttUploadToArea:"N",AttachToken:null,EndState:null,IsModified:false,History:null,ReciveNumber:null,Proposition:3,IsNewDraft:false,ExampleDraft:null,HasModified:true,DecisionDate:null,Suggestion:[]};
}

const jsonBlob=o=>new Blob(["\\ufeff"+JSON.stringify(o)],{type:"application/json"});






const ATT_TAB="調檔", FORM_TAB="書表", OWN_TAB="自己補的附件";
let ATTJOBS=[], attBusy=false, OWNATT=[];

function payIn(c){const P=payOf(c),o={受款人:P.受款人||"",金融機構:P.金融機構||"",帳號:P.帳號||"",統一編號:P.統一編號||""};return Object.values(o).some(Boolean)?{受款人資訊:o}:{}}

async function formsAll(){const t=await readTab(FORM_TAB,"A1:I");if(t.head.indexOf("結構")<0)throw new Error("工作橋接表「書表」分頁的欄名不對");return t.rows.filter(r=>r["狀態"]==="現行")}
const MT_SHEET="結構說明：文件的段落 id 是 b數字、表格是 t數字，格子寫成 \\"t0.r2.c1\\"（第 0 個表格第 2 列第 1 格，都從 0 起算）；試算表的格子寫 A1 位址。\\n指令格式（每張一行 JSON）：{\\"form\\":代號,\\"ops\\":[...]}。ops 每項是 {\\"op\\":\\"after\\",\\"at\\":位置,\\"label\\":標籤原文,\\"text\\":要接的字}、{\\"op\\":\\"replace\\",\\"at\\":位置,\\"find\\":原文,\\"text\\":新字}、{\\"op\\":\\"check\\",\\"at\\":位置,\\"option\\":選項文字（□後面的字）}、{\\"op\\":\\"set\\",\\"at\\":位置,\\"text\\":整格內容（換行用 \\\\n）}。label、find、option 一定要照結構裡的原文。結構讀不到的那張就不要輸出。";

const accDate=o=>toIso(o.okDate)||toIso(o.fDate)||toIso((String(o.file||"").match(/^\\d{6,7}/)||[""])[0])||toIso(o.docDate)||"";

function attJob(r){
  let p={};try{p=JSON.parse(r["調檔單"]||"{}")}catch(e){}
  const st=r["狀態"]||"待處理",done=st!=="待處理"&&st!=="處理中",res=String(r["結果"]||"");
  const bad=n=>done&&res.split("\\n").some(l=>/^✕/.test(l.trim())&&l.includes(n));
  const ord=x=>{const k=attKey(x.n);return k?(k[0]==="函"?1000:0)+ +k.replace("函",""):9999};
  const list=[...(p.附件||[]).map(a=>{const n=\`\${attLab(a.編號)}-\${a.名稱||a.檔名||""}\`;return {n,k:bad(n)?"bad":""}}),
    ...(p.缺件||[]).map(x=>{const m=String(x).match(/^((?:函)?附件[^：:]*?)[：:]/);let n=(m?m[1]:String(x)).replace(/^附件函(附件)?/,"函附件");const g=n.match(/^函附件(?!\\s*\\d)\\s*[-－]?(.*)$/);if(g)n="函附件1-"+g[1];return {n,k:"self"}})]
    .sort((a,b)=>ord(a)-ord(b));
  const own=OWNATT.filter(o=>o.at===String(r["申請時間"]||"")&&pid(o.url)===pid(r["案件連結"]));
  list.forEach(x=>{const n=attKey(x.n),o=n&&own.find(y=>y.no===n);if(o){x.k="got";x.f=o.file}});
  const ymd=String(r["處理時間"]||"").match(/^(\\d{4})-(\\d{2})-(\\d{2})/);
  let fn="";try{fn=decodeURIComponent((String(r["輸出資料夾"]||"").match(/#(.+)$/)||[])[1]||"")}catch(e){}
  const sub=fn||\`\${r["用途"]||"公文"}附件_\${ymd?\`\${+ymd[1]-1911}\${ymd[2]}\${ymd[3]}_…\`:"製作日期時間"}\`;
  return {at:String(r["申請時間"]||""),name:r["案件"]||"",url:r["案件連結"]||"",use:r["用途"]||"",done,st,where:[r["案件"]||"",...String(r["輸出路徑"]||"").split("/"),sub].map(x=>String(x).trim()).filter(Boolean),list};
}

function attLab(no){const s=String(no??"").trim();if(/^函/.test(s))return "函附件"+((s.match(/\\d+/)||["1"])[0]);return "附件"+s}

function attKey(n){const m=String(n).match(/(函)?附件\\s*(\\d+)/);return m?(m[1]?"函":"")+m[2]:""}
const attTime=j=>Date.parse(j.at.replace(" ","T")+":00+08:00")||0;

function attWhere(j){
  return \`<div class="att-where"><b>附件會放在公務端雲端硬碟</b><div class="att-path">\${j.where.map(esc).join(" › ")}</div></div>\${j.list.some(x=>x.k==="self"||x.k==="bad")?\`<div class="att-tip">自己做好的附件放進這個資料夾，檔名用上面的開頭（例如「附件1-」「函附件1-」）</div>\`:""}<ol class="att-ol">\${j.list.map(x=>\`<li class="\${x.k}">\${esc(x.n)}\${x.k==="self"?"<small>（自己附）</small>":x.k==="bad"?"<small>（沒做出來，自己附）</small>":x.k==="got"?\`<small>（已補上：\${esc(x.f)}）</small>\`:""}</li>\`).join("")}</ol>\`;
}
function attJobHtml(j,open){
  return \`<details class="att-job" data-at="\${esc(j.at)}"\${open?" open":""}><summary><b>\${esc(j.name)}｜\${esc(j.use)}附件</b><span class="num">\${esc(j.at.slice(5).replace("-","/"))}\${j.done?"":"・製作中"}</span></summary>\${attWhere(j)}</details>\`;
}

let attWrapOpen=false;
try{attWrapOpen=localStorage.getItem("lvyue-att-open")==="1"}catch(e){}
function attRender(){
  const box=$("view-att");if(!box)return;
  const wk=j=>Date.now()-attTime(j)<7*864e5;
  let L=view==="home"?ATTJOBS.filter(wk):isCaseView(view)?ATTJOBS.filter(j=>pid(j.url)===pid(view)&&wk(j)):[];
  L=L.slice(0,6);
  const was=new Set([...box.querySelectorAll("details[open]")].map(d=>d.dataset.at));
  box.hidden=!L.length;
  box.innerHTML=L.length?\`<details class="att-wrap"\${attWrapOpen?" open":""}><summary><h2 id="h-att">最近 7 天內送出的附件</h2><span class="num">\${L.length} 筆</span></summary><div class="att-list">\${L.map(j=>attJobHtml(j,was.has(j.at))).join("")}</div></details>\`:"";
  const w=box.querySelector(".att-wrap");if(w)w.addEventListener("toggle",()=>{attWrapOpen=w.open;try{localStorage.setItem("lvyue-att-open",attWrapOpen?"1":"0")}catch(e){}});
  const ej=$("eng-job");if(ej&&ENG&&ENG.jobAt){const j=ATTJOBS.find(x=>x.at===ENG.jobAt&&pid(x.url)===pid(ENG.c.url));if(j)ej.innerHTML=attWhere(j)}
}
async function ownLoad(){
  try{const t=await tabRead(OWN_TAB,"A1:H");if(t&&t.head.indexOf("檔案ID")>=0)OWNATT=t.rows.filter(r=>r["檔案ID"]).map(r=>({at:r["調檔申請時間"],url:r["案件連結"],name:r["案件"],no:String(r["附件編號"]),item:r["附件名稱"],file:r["檔名"],id:r["檔案ID"]}))}catch(e){}
  return OWNATT;
}

function ownOf(c){
  const m=new Map();
  OWNATT.filter(o=>pid(o.url)===pid(c.url)).sort((a,b)=>b.at.localeCompare(a.at)).forEach(o=>{const k=o.item||o.file,cur=m.get(k);if(!cur||(!/\\.pdf$/i.test(cur.file)&&/\\.pdf$/i.test(o.file)))m.set(k,o)});
  return [...m.values()];
}
async function attLoad(){
  if(!mcp||attBusy)return;attBusy=true;
  try{await ownLoad();const t=await readTab(ATT_TAB,"A1:J");if(t.head.indexOf("調檔單")>=0)ATTJOBS=t.rows.filter(r=>r["申請時間"]).map(attJob).sort((a,b)=>b.at.localeCompare(a.at))}catch(e){}
  finally{attBusy=false;attRender()}
}

setInterval(()=>{if(!document.hidden&&ATTJOBS.some(j=>!j.done&&Date.now()-attTime(j)<3600e3))attLoad()},60000);

const EXREQ_TAB="存成例稿";

function exName(o,it,stage,lab){
  const clean=s=>String(s||"").replace(/[\\\\\\x2F:*?"<>|｜]/g,"").replace(/[：:\\s　]+/g,"").trim();
  const item=clean(String(lab&&lab.label||(it&&it.name)||"").replace(/^第\\d+期[：:]?/,""));
  const stg=clean(/^第\\d+期/.test(stage||"")?stage:(String(it&&it.name||"").match(/^第\\d+期/)||[""])[0]||"");
  const what=(stg+item+(lab&&lab.step?"-"+clean(lab.step):"")).slice(0,40)||"公文";
  const kind=clean(o&&o.kind)||"公文",d=accDate(o||{}),m=String(d).match(/^(\\d{4})-(\\d{2})-(\\d{2})/);
  return [what,kind,m?\`\${+m[1]-1911}\${m[2]}\${m[3]}\`:""].filter(Boolean).join("_");
}
async function exRequest(o,c,it,stage,lab){
  let t=await tabRead(EXREQ_TAB,"A1:M").catch(()=>null);
  if(!t||t.head.indexOf("檔案ID")<0)throw new Error("工作橋接表沒有「存成例稿」分頁：公務帳號的 Apps Script 要先更新到 v4 並執行 exampleSetup。");
  if(t.rows.some(r=>r["檔案ID"]===o.id&&r["狀態"]!=="失敗"))return "這份公文之前已經申請過存成例稿";
  const val={"申請時間":nowStr(),"檔案ID":o.id,"檔名":o.file||"","案件":c?c.name:"","案件全名":c?c.full:"","案號":c?cgNo(c)||c.no:"","廠商":c?[vendorFull(c),c.vendor].filter(Boolean).join("、"):"","狀態":"待處理","階段":scopeOf({it,stage,o}).join("、"),"例稿檔名":exName(o,it,stage,lab)};
  if(t.head.indexOf("例稿檔名")<0){await sheetWrite(\`\${EXREQ_TAB}!\${colL(t.head.length)}1\`,[["例稿檔名"]]);t.head.push("例稿檔名")}
  const n=t.len+1,row=t.head.map(h=>String(val[h]??""));
  await sheetWrite(\`\${EXREQ_TAB}!A\${n}:\${colL(t.head.length-1)}\${n}\`,[row]);
  return \`已送出存成例稿：公務端去個資後（約 20 分鐘）會存進 02_履約助手公文範例，檔名「\${val["例稿檔名"]}」\`;
}





const PF={files:[],parsed:null,busy:false,written:false,caseUrl:""};
let pastTouched=false;

function fillCaseSelect(){
  $("case-list").innerHTML=CASES.filter(c=>!c.items.length).map(c=>\`<option value="\${esc(c.name)}">\${esc(c.vendor||"")}</option>\`).join("");
  pSteps();
}
const emptyCase=n=>CASES.find(c=>!c.items.length&&c.name===n);
$("new-name").addEventListener("input",()=>{
  const c=emptyCase($("new-name").value.trim());
  if(c&&!$("new-vendor").value.trim()&&c.vendor)$("new-vendor").value=c.vendor;
  $("new-name").classList.remove("bad");pReset();
});
$("new-vendor").addEventListener("input",()=>{$("new-vendor").classList.remove("bad");pReset()});

$("award-date").addEventListener("change",()=>{const v=$("award-date").value;if(v&&!pastTouched)$("mark-past").checked=(Date.parse(TODAY)-Date.parse(v))/864e5>60;pReset()});
$("mark-past").addEventListener("change",()=>{pastTouched=true});
$("b-kind").addEventListener("change",()=>{$("b-fix-f").hidden=$("b-kind").value!=="指定日期"});


const FKINDS=[["contract","契約"],["rfp","需求說明書／RFP"],["budget","經費分析表"],["proposal","議定項目／建議書"],["award","決標公告"],["none","不用解析"],["unknown","請選擇類型"]];
const FRULES=[["award",/決標/],["proposal",/議定|建議書|優於規格|優規/],["budget",/經費|預算|分析表|單價|價目/],["rfp",/需求說明|需求書|RFP|工作說明|規格書/i],["none",/投標須知|切結|聲明書|標單|報價單/],["contract",/契約|合約/]];
const CRULES=[["award",/決標日期|決標公告|得標廠商|決標金額|決標方式/g],["contract",/立契約人|契約價金|契約總價|第\\s*[一二三]\\s*條|機關與廠商|甲方|乙方/g],["rfp",/需求說明書|建議書徵求|工作項目|查核點|交付項目|工作內容/g],["budget",/經費|單價|小計|合計|數量|人月/g],["proposal",/議定|優於|承諾|加值/g]];
let pfid=0;
async function sniff(it){
  try{
    const t=(await fileText(it.file,"")).slice(0,6000);
    const sc=CRULES.map(([k,re])=>[k,(t.match(re)||[]).length]).sort((a,b)=>b[1]-a[1]);
    it.kind=sc[0][1]>=3?sc[0][0]:"unknown";
  }catch(e){it.kind="unknown"}
  renderFiles();if(it.kind==="award")awardSniff(it);
}

const awardDateOf=t=>{
  const m=String(t).replace(/\\s+/g," ").match(/決標日期[\\s:：|]*(\\d{2,4})\\s*[\\x2F\\-.年]\\s*(\\d{1,2})\\s*[\\x2F\\-.月]\\s*(\\d{1,2})/);
  if(!m)return "";let y=+m[1];if(y<1911)y+=1911;
  const iso=\`\${y}-\${String(m[2]).padStart(2,"0")}-\${String(m[3]).padStart(2,"0")}\`;
  return isNaN(Date.parse(iso))?"":iso;
};
async function awardSniff(it){
  try{
    const d=awardDateOf(await fileText(it.file,""));
    if(!d){toast(\`「\${it.name}」裡找不到決標日期，請自己填決標日\`);return}
    const el=$("award-date");
    if(!el.value){el.value=d;el.dispatchEvent(new Event("change"));toast(\`已從決標公告帶入決標日 \${d}\`)}
    else if(el.value!==d)toast(\`決標公告的決標日期是 \${d}，和你填的 \${el.value} 不同，請確認\`);
  }catch(e){toast(\`「\${it.name}」讀不出來：\${e.message||e}\`)}
}
function addFiles(list){
  list.forEach(f=>{
    const ext=(f.name.split(".").pop()||"").toLowerCase(),base=f.name.replace(/\\.[^.]+$/,"");
    if(!/^(pdf|docx?|xlsx|xls)$/.test(ext)){toast(\`「\${f.name}」的格式不支援，請用 .doc、.docx、.pdf 或 .xlsx\`);return}
    const it={id:++pfid,file:f,name:f.name,ext,kind:""};
    const hit=FRULES.find(([,re])=>re.test(base));
    if(hit)it.kind=hit[0];else if(/^xlsx?$/.test(ext))it.kind="budget";
    PF.files.push(it);if(!it.kind)sniff(it);else if(it.kind==="award")awardSniff(it);
  });
  pReset();renderFiles();
}
function renderFiles(){
  const dis=PF.busy?" disabled":"";
  $("pf-files").innerHTML=PF.files.map(f=>\`<li class="pf-file"><span class="pf-ext \${esc(f.ext)}">\${esc(f.ext.toUpperCase())}</span><span class="pf-fn" title="\${esc(f.name)}">\${esc(f.name)}</span><span class="pf-cls">\${f.kind?\`<select data-fid="\${f.id}" class="k-\${f.kind}" aria-label="\${esc(f.name)} 文件類型"\${dis}>\${FKINDS.filter(k=>k[0]!=="unknown"||f.kind==="unknown").map(k=>\`<option value="\${k[0]}"\${k[0]===f.kind?" selected":""}>\${k[1]}</option>\`).join("")}</select>\`:'<span class="pf-wait">判斷中</span>'}</span><button class="pf-rm" type="button" data-rm="\${f.id}" aria-label="移除 \${esc(f.name)}"\${dis}>×</button></li>\`).join("");
  const has=k=>PF.files.some(f=>f.kind===k);
  $("pf-need").innerHTML=[["contract","契約",1],["rfp","需求說明書"],["budget","經費分析表"],["proposal","議定項目"],["award","決標公告"]].map(([k,t,m])=>\`<span class="\${has(k)?"ok":""}\${m?" must":""}">\${has(k)?"✓ ":""}\${t}</span>\`).join("");
  $("pf-need").hidden=!PF.files.length;
  $("parse-go").disabled=PF.busy||!sample||!has("contract")||PF.files.some(f=>!f.kind||f.kind==="unknown");
}
$("pf-files").addEventListener("change",e=>{const s=e.target.closest("select[data-fid]");if(!s)return;const it=PF.files.find(x=>x.id==s.dataset.fid);it.kind=s.value;pReset();renderFiles();if(it.kind==="award")awardSniff(it)});
$("pf-files").addEventListener("click",e=>{const b=e.target.closest("[data-rm]");if(!b)return;PF.files=PF.files.filter(x=>x.id!=b.dataset.rm);pReset();renderFiles()});
const pfDrop=$("pf-drop");
["dragenter","dragover"].forEach(t=>pfDrop.addEventListener(t,e=>{e.preventDefault();if(!PF.busy)pfDrop.classList.add("over")}));
["dragleave","drop"].forEach(t=>pfDrop.addEventListener(t,e=>{e.preventDefault();pfDrop.classList.remove("over")}));
pfDrop.addEventListener("drop",e=>{if(!PF.busy)addFiles([...e.dataTransfer.files])});
$("pf-input").addEventListener("change",e=>{if(!PF.busy)addFiles([...e.target.files]);e.target.value=""});

function pSteps(){
  const s1=!!($("new-name").value.trim()&&$("new-vendor").value.trim());
  const done=[s1,s1&&!!PF.parsed,PF.written,PF.written];
  let cur=done.findIndex(x=>!x);if(cur<0)cur=4;
  const vis=[1,2,3,4].filter(i=>!$("ps"+i).hidden);
  [1,2,3,4].forEach(i=>{const el=$("ps"+i);el.classList.toggle("done",done[i-1]);el.classList.toggle("on",i-1===cur);el.classList.toggle("end",i===vis[vis.length-1])});
}

function pReset(){
  if(PF.busy||PF.written){pSteps();return}
  PF.parsed=null;$("ps3").hidden=true;$("ps4").hidden=true;$("pf-px").hidden=true;pSteps();
}
const smooth=()=>matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth";
function pShow(id){$(id).hidden=false;pSteps();setTimeout(()=>$(id).scrollIntoView({behavior:smooth(),block:"start"}),30)}

const SPR={body:["...ooooooooo....","...owwwwwwwoo...","...owwwwwwwofo..","...owwwwwwwoffo.","...owwwwwwwoooo.","...owwwwwwwwwwo.","...owwwwwwwwwwo.","...owweewwweewo.","...owweewwweewo.","...owpwwwowwpwo.","...owwwwwwwwwwo.","...owllllllllwo.","...owwwwwwwwwwo.","...owllllllwwwo.","...owwwwwwwwwwo.","...oooooooooooo."],
  a:[".....kk....kk...","....kkk...kkk..."],b:["......kk..kk....","......kkk.kkk..."]};
function drawSprite(cv,fr){
  const g=cv.getContext("2d"),cs=getComputedStyle(document.documentElement),v=n=>cs.getPropertyValue(n).trim();
  const col={o:v("--accent"),w:v("--surface"),f:v("--accent-soft"),e:v("--ink"),p:"#F29BB4",l:v("--faint"),k:v("--accent")};
  g.clearRect(0,0,16,18);[...SPR.body,...SPR[fr]].forEach((r,y)=>[...r].forEach((c,x)=>{if(c!=="."){g.fillStyle=col[c];g.fillRect(x,y,1,1)}}));
}
const PXC=40;
$("pf-bar").innerHTML=Array.from({length:PXC*3},(_,i)=>\`<i data-c="\${i%PXC}" class="\${(Math.floor(i/PXC)+i%PXC)%2?"alt":""}"></i>\`).join("");
const pxCells=[...$("pf-bar").children];
let pxTimer=null,pxF=0,pxP=0;
function pxSet(p,msg){
  pxP=Math.max(pxP,Math.min(100,p));const on=Math.round(pxP/100*PXC);
  pxCells.forEach(c=>{const x=+c.dataset.c;c.classList.toggle("on",x<on);c.classList.toggle("head",x===on&&pxP<100)});
  $("pf-pct").textContent=Math.floor(pxP)+"%";$("pf-bar").setAttribute("aria-valuenow",Math.floor(pxP));$("pf-sprite").style.left=pxP+"%";
  if(msg!=null)$("pf-msg").textContent=msg;
}
function pxStart(){
  pxP=0;pxSet(0,"讀取文件");$("pf-px").hidden=false;$("pf-sprite").classList.add("hop");
  clearInterval(pxTimer);pxTimer=setInterval(()=>{pxF++;drawSprite($("pf-sprite"),pxF%4<2?"a":"b")},120);
  setTimeout(()=>$("pf-px").scrollIntoView({behavior:smooth(),block:"center"}),30);
}
function pxStop(){clearInterval(pxTimer);pxTimer=null;$("pf-sprite").classList.remove("hop");drawSprite($("pf-sprite"),"a")}

const loaded={};
function loadScript(src){return loaded[src]||(loaded[src]=new Promise((ok,bad)=>{const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>{delete loaded[src];bad(new Error("無法載入文件讀取元件"))};document.head.append(s)}))}
async function docxText(ab){
  await loadScript(LIB.mammoth);
  const {value}=await window.mammoth.convertToHtml({arrayBuffer:ab});
  const d=new DOMParser().parseFromString(value,"text/html"),out=[];
  const walk=n=>{
    if(n.nodeType===3){if(n.textContent.trim())out.push(n.textContent);return}
    if(n.nodeType!==1)return;
    if(n.tagName==="TABLE"){n.querySelectorAll("tr").forEach(tr=>out.push([...tr.children].map(td=>td.textContent.replace(/\\s+/g," ").trim()).join(" | ")));return}
    if(/^(P|H[1-6]|LI)$/.test(n.tagName)){out.push(n.textContent);return}
    n.childNodes.forEach(walk);
  };
  d.body.childNodes.forEach(walk);
  return out.join("\\n");
}

const PAGE=/^〔第(\\d+)頁〕$/;
async function pdfText(ab,marks){
  await loadScript(LIB.pdf);await loadScript(LIB.pdfw);
  const lib=window.pdfjsLib;lib.GlobalWorkerOptions.workerSrc=LIB.pdfw;
  const doc=await lib.getDocument({data:new Uint8Array(ab),isEvalSupported:false}).promise,out=[];
  for(let i=1;i<=doc.numPages;i++){
    if(marks)out.push(\`〔第\${i}頁〕\`);
    const tc=await (await doc.getPage(i)).getTextContent();let last=null,line="";
    for(const it of tc.items){const y=it.transform[5];if(last!==null&&Math.abs(y-last)>2){out.push(line);line=""}line+=it.str;last=y}
    out.push(line);
  }
  return out.join("\\n");
}
async function xlsxText(ab){
  await loadScript(LIB.xlsx);
  const wb=window.XLSX.read(ab,{type:"array"});
  return wb.SheetNames.map(n=>"【工作表："+n+"】\\n"+window.XLSX.utils.sheet_to_csv(wb.Sheets[n],{blankrows:false}).split("\\n").map(l=>l.replace(/,+$/,"")).filter(Boolean).join("\\n")).join("\\n\\n");
}
async function fileText(f,kind){
  const ext=(f.name.split(".").pop()||"").toLowerCase(),ab=await f.arrayBuffer();
  if(ext==="docx")return docxText(ab);
  if(ext==="pdf")return pdfText(ab,kind==="contract"||kind==="rfp");
  if(ext==="xlsx"||ext==="xls")return xlsxText(ab);
  if(ext==="doc")return docText(ab);
  throw new Error(\`「\${f.name}」的格式不支援，請用 .doc、.docx、.pdf 或 .xlsx\`);
}

async function docText(ab){
  await loadScript(LIB.xlsx);
  const CFB=window.XLSX&&window.XLSX.CFB;if(!CFB)throw new Error("無法載入舊版 Word 讀取元件");
  let cfb;try{cfb=CFB.read(new Uint8Array(ab),{type:"array"})}catch(e){throw new Error("這個 .doc 檔讀不出來，請另存成 .docx 或 PDF")}
  const get=n=>{const e=CFB.find(cfb,n);return e&&e.content&&e.content.length?Uint8Array.from(e.content):null};
  const wd=get("WordDocument");if(!wd)throw new Error("這個 .doc 檔不是 Word 文件，請另存成 .docx 或 PDF");
  const u16=(b,o)=>b[o]|b[o+1]<<8,u32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
  if(u16(wd,0)!==0xA5EC)throw new Error("這個 .doc 檔是更舊的 Word 格式，請另存成 .docx 或 PDF");
  const flags=u16(wd,0x0A);
  if(flags&0x0100)throw new Error("這個 .doc 檔有密碼保護，請解除後另存成 .docx 或 PDF");
  const tbl=get(flags&0x0200?"1Table":"0Table");if(!tbl)throw new Error("這個 .doc 檔讀不出來，請另存成 .docx 或 PDF");

  let o=32;o+=2+u16(wd,o)*2;const lw=o+2;o+=2+u16(wd,o)*4;o+=2;
  const ccpText=u32(wd,lw+12),fcClx=u32(wd,o+33*8),lcbClx=u32(wd,o+33*8+4);
  let p=fcClx;const end=fcClx+lcbClx;
  while(p<end&&tbl[p]===1)p+=3+u16(tbl,p+1);
  if(tbl[p]!==2)throw new Error("這個 .doc 檔讀不出來，請另存成 .docx 或 PDF");
  const lcb=u32(tbl,p+1);p+=5;const n=(lcb-4)/12;
  const d16=new TextDecoder("utf-16le"),d8=new TextDecoder("windows-1252");
  let s="";
  for(let i=0;i<n&&s.length<ccpText;i++){
    const cp0=u32(tbl,p+i*4),cp1=u32(tbl,p+(i+1)*4),fv=u32(tbl,p+(n+1)*4+i*8+2),len=cp1-cp0;
    if(fv&0x40000000){const fc=(fv&0x3FFFFFFF)/2;s+=d8.decode(wd.subarray(fc,fc+len))}
    else s+=d16.decode(wd.subarray(fv,fv+2*len));
  }
  s=s.slice(0,ccpText);

  let t="";const st=[];
  for(const ch of s){if(ch==="\\x13"){st.push(1);continue}if(ch==="\\x14"){if(st.length)st[st.length-1]=0;continue}if(ch==="\\x15"){st.pop();continue}if(!st.some(x=>x))t+=ch}

  return t.replace(/\\x07\\x07/g,"\\n").replace(/\\x07/g," | ").replace(/[\\r\\x0b\\x0c]/g,"\\n").replace(/[\\x00-\\x08\\x0e-\\x1f]/g,"").split("\\n").map(l=>l.trim()).filter(Boolean).join("\\n");
}

const DROP=new Set("四 六 九 十 十四 十六 十七 十八 十九 二十".split(" "));
const PROPOSAL_KEY=/優於|優規|加值|承諾|自提|創新|創意|額外|免費/;
function clean(t,kind){
  t=t.replace(/[ \\t　 ]+/g," ");
  let out=t.split(/\\n/).map(s=>s.trim()).filter(s=>s&&!/^□/.test(s)).join("\\n");
  if(kind==="contract"){
    const parts=out.split(/\\n(?=第[一二三四五六七八九十]+條)/);

    if(parts.length>=8)out=parts.map(p=>{const m=p.match(/^第([一二三四五六七八九十]+)條/);return !m||!DROP.has(m[1])?p:p.split("\\n").filter(l=>PAGE.test(l)).join("\\n")}).filter(Boolean).join("\\n");
  }
  if(kind==="proposal"&&out.length>15000){
    const lines=out.split("\\n"),keep=new Set();
    lines.forEach((l,i)=>{if(PROPOSAL_KEY.test(l))for(let j=Math.max(0,i-3);j<=Math.min(lines.length-1,i+3);j++)keep.add(j)});
    out=[...keep].sort((a,b)=>a-b).map(i=>lines[i]).join("\\n");
  }
  return out;
}

function articleToc(raw){
  let page=0,toc=[];
  raw.split("\\n").forEach(l=>{
    l=l.replace(/[\\s　]+/g," ").trim();
    const pm=l.match(PAGE);if(pm){page=+pm[1];return}
    const m=l.match(/^第\\s*(\\d+|[一二三四五六七八九十]+)\\s*條\\s*(.*)$/);if(!m||!page)return;
    const n=num(m[1].replace(/\\s/g,""));
    if(n===1&&toc.length&&l.length<=40)toc=[];
    if(n!==toc.length+1)return;
    toc.push({條次:\`第\${m[1].replace(/\\s/g,"")}條\`,n,標題:m[2].replace(/[：:，,。\\s]+$/,"").slice(0,30),起:page});
  });
  const pages=(raw.match(/〔第\\d+頁〕/g)||[]).length;
  return toc.map((t,i)=>{const end=i+1<toc.length?Math.max(t.起,toc[i+1].起):pages||t.起;return {條次:t.條次,n:t.n,標題:t.標題,頁:end>t.起?\`\${t.起}-\${end}\`:\`\${t.起}\`}});
}
const pageMax=s=>Math.max(0,...(String(s||"").match(/\\d+/g)||[]).map(Number));

function buildDocIndex(metas,aiIdx){
  const docs=metas.map(m=>{
    const cands=aiIdx.filter(x=>(str(x["文件"])==="契約")===(m.kind==="contract"));
    const ai=cands.find(x=>str(x["檔名"])===m.name)||cands.find(x=>str(x["檔名"])&&(m.name.includes(str(x["檔名"]))||str(x["檔名"]).includes(m.name)))||(metas.filter(y=>y.kind===m.kind).length===1?cands[0]:null);
    const byN=new Map(m.toc.map(t=>[t.n,t]));
    const marks=(ai&&Array.isArray(ai["標記"])?ai["標記"]:[]).map(x=>{
      const o={名稱:str(x["名稱"]),條次:str(x["條次"]),頁:str(x["頁"])};
      const ns=[...o.條次.matchAll(/第\\s*(\\d+|[一二三四五六七八九十]+)\\s*條/g)].map(a=>num(a[1])).filter(n=>byN.has(n));
      if(ns.length)o.頁=ns.map(n=>byN.get(n).頁).join(",");
      if(m.ext!=="pdf")delete o.頁;else if(!o.頁)delete o.頁;
      return o;
    }).filter(x=>x.名稱);
    if(m.kind==="contract"&&m.ext==="pdf"){
      const pay=marks.filter(x=>/付款|給付/.test(x.名稱)&&x.頁),max=Math.max(0,...pay.map(x=>pageMax(x.頁)));
      if(max)marks.push({名稱:"付款簽附件（契約首頁至付款辦法）",頁:\`1-\${max}\`});
    }
    const d={類別:m.kind==="contract"?"契約":"RFP",檔名:m.name,格式:m.ext};
    if(m.ext==="pdf")d.總頁數=m.pages;else d.頁碼說明="Word 檔沒有固定頁碼，只記條次；要依頁數截取請改上傳 PDF";
    if(m.toc.length)d.條文目錄=m.toc.map(({n,...t})=>t);
    d.標記=marks;
    return d;
  });
  return docs;
}
const bytes=s=>new TextEncoder().encode(s).length;
const KEY=/期|日|款|金額|元|保證金|驗收|履約|交付|報告|付款|決標|保固|會議|％|%|月|週|工作天/;

const LABEL={contract:"契約",rfp:"需求說明書／RFP",budget:"經費分析表",proposal:"價格以外議定項目／服務建議書（優規）",award:"決標公告"};
function buildPrompt(docs,award){
  const head=\`你是政府機關委外案的履約管理助手。請閱讀下列契約文件，整理成「契約基準」：承辦人在履約期間要追蹤的每一項交付、付款、保證金、驗收與工作義務，一項一筆。
今天是 \${TODAY}。\${award?\`承辦人提供的決標日：\${award}。\`:""}有【決標公告】時，公告上的「決標日期」就是決標日；決標金額、得標廠商可用來核對案件資料。
起算點：先看契約的履約期限條款，判斷履約期間與各項期限從哪一天起算——決標日（含「決標日起」「決標次日起」）、契約生效日（含「契約生效日起」「簽約次日起」等以契約成立為準的寫法），或契約寫明的指定日期（例如「自115年1月1日起」），輸出在案件資料的「起算點」，原文寫在「起算規定」。契約簽署頁標「契約生效日」的日期就是契約生效日；第一條寫「契約自決標之日起生效」時，決標日等於契約生效日。依起算點推算期限：起算點是決標日就用決標日，是契約生效日就用契約生效日，不可互相代替；起算點的日期文件裡找不到、承辦人也沒提供時，期限填 null、期限規則照寫原文，並寫進 notes。

規則：
1. 類型只能是：交付項目、里程碑、付款期、工作項目。
2. 結構與命名（N 用阿拉伯數字，冒號用全形「：」）：
- 依需求說明書（RFP）的查核點分期。每一期依序列下列各筆：
 (1) 成果繳交：每個查核點各一筆（同一期有好幾個查核點、各自有繳交期限時，就分開列好幾筆）。項目寫「第N期：交付品項摘要(民國年/月/日)」，括號是 RFP 查核點的繳交期限，例如「第2期：年度工作計畫＋第2期報告(115/10/9)」；類型「交付項目」；「期限」欄填同一天的西元日期。契約對審查有天數規定時（例如「機關於收受後14日內審查」），寫在這一筆的「備註」。
 不要列審查、二次繳交、二次審查：網頁會在收到成果後，在該查核點自己長出「審查」「2次成果繳交」「2次審查」等步驟。
 (2) 查驗付款：項目寫「第N期：查驗付款」，類型「付款期」；該期的金額、經費科目、付款條件寫在這一筆。某一期契約沒有對應的期款時（例如完成第1、2期工作才付第1期款），那一期不列這一筆；付款列在實際付款的那一期，「付款條件」寫明完成哪幾期工作。
 最後一期不列 (2)，改列下列各筆（依序）：
 「第N期：簽主驗」類型「工作項目」；
 「第N期：辦驗收」類型「工作項目」，「期限規則」寫契約的驗收規定（例如「無初驗；接獲備驗通知後30日內辦理驗收」），「推算日期」依最後一期交付推算驗收日，並寫「推算依據」；這一筆的實際日期就是驗收合格日（保固起算日）；
 「第N期：驗收紀錄」類型「工作項目」（記驗收紀錄核准日）；
 「第N期：繳納保固金」類型「里程碑」，只有契約要求繳保固保證金時才列，金額填保固保證金，「期限規則」寫繳納規定，「推算日期」同驗收推算日；
 「第N期：簽付款」類型「付款期」，該期的金額、經費科目、付款條件寫在這一筆，「推算日期」＝驗收推算日＋契約的付款天數；
 「第N期：通知付款」類型「工作項目」。
 (2) 查驗付款的項目名稱不寫期限，項目的「第N期」是工作期，不是契約的期款序號（例如契約第1期款要完成第1、2期工作，就寫「第2期：查驗付款」）；契約有付款天數規定時，依該期最後一個查核點的繳交期限推算「推算日期」並寫「推算依據」，沒有規定就填 null。
- 定期重複的工作（例如專案工作會議、定期維護、每季安全性檢測報告），依頻率在整個履約期間逐次展開，每次一筆：項目寫「工作名稱 第N次（民國YYY年M月）」，例如「工作會議 第1次（115年10月）」；按季的寫「第N次（115年第4季）」。類型「工作項目」；契約明定日期才填「期限」，否則依頻率填「推算日期」。
- 定期義務常藏在長段落或括號裡：請逐一搜尋所有文件中「每日、每週、每月、每季、每半年、每年、定期、例行」等字眼，每一項定期義務（含要交的報告，例如定期維護與定期維護報告、系統備份、弱點掃描）都要依上一條展開，不可遺漏。
- 契約「服務水準及績效違約金」表列出的每一個評估項目，都要確認有對應的契約基準；找不到對應的，寫進 notes 請承辦人確認。
- 優規（廠商在價格以外議定項目或服務建議書中承諾優於招標規格的事項）：每一項各列一筆，項目寫「優規：承諾內容摘要」，例如「優規：提前提出建議方案初稿及預定時程」；類型「工作項目」；依據寫「價格以外議定項目第N項」；議定項目有價格就填「金額」；期限依承諾內容推算。履約期間重複的優規（例如每年加辦2場活動），比照定期工作逐次展開，項目寫「優規：工作名稱 第N次（民國YYY年度或YYY年M月）」。
- 保固期間仍須持續辦理的定期工作（例如保固期間每月定期維護），履約期間的逐次項目照上一條展開，並在各列「備註」寫明「保固期間仍須辦理」；同時把這項工作列進 warranty 的「定期工作」。保固期間的逐次項目不要自己展開，由系統依 warranty 產生。
- 履約保證金：列「繳交履約保證金 X萬元」，類型「里程碑」；契約有規定發還時點的，另列「發還履約保證金」，類型「里程碑」。「決標／契約生效」「履約期限屆滿」「全案驗收」不要列：案件資料已有履約期間，驗收列在最後一期的「辦驗收」。
- 保固判斷：先判斷本案有沒有保固，並輸出 warranty 那一行。有保固的條件（符合任一項）：契約保固條款勾選或寫明保固期間；要求繳交保固保證金；需求說明書規定驗收後的保固服務或保固期間維運。沒有保固的情形：保固條款未勾選、寫明免保固或不適用，或文件完全沒有保固期間、保固保證金與驗收後保固義務（例如純調查、教育訓練等已於履約期間完成的勞務）。僅有「保固」字眼但沒有具體義務時，判斷為沒有保固，並寫進 notes 請承辦人確認。不可因案件類型自行假設有保固。
- 保固不要列成項目：保固保證金已列在最後一期的「繳納保固金」；保固期滿、退還保固保證金與保固期間的逐次工作都由系統依 warranty 產生（保固只留「保固：保固期滿」「保固：退還保固保證金」兩列）。保固期間不定期、事件發生才啟動的義務（例如瑕疵修復時限）不要另列，寫進 warranty 的「保固義務」；保固期間定期重複的工作（例如每月定期維護、每季巡檢）寫進 warranty 的「定期工作」。項目名稱不可以「保固」開頭。判斷沒有保固就都不列。
- warranty 那一行的欄位：「期間」寫契約原文（例如「驗收合格日起1年」）；「保固月數」換算成月數（1年＝12）；「保證金」是保固保證金金額（元）；「發還天數」是保固期滿後幾日內發還保固保證金，「發還規定」寫原文；「依據」寫保固條款條次（例如「契約第13條」），「發還依據」寫發還保固保證金的條次（例如「契約第11條(一)2」）；「保固範圍」寫保固涵蓋的標的（例如「全案規劃內容、建置系統」）；「保固義務」寫事件型義務的原文摘要（例如「接獲通知1日曆天內回復、3日曆天內完成修復」）；「定期工作」每項寫「名稱」（例如「定期維護」）、「每幾個月」（每月＝1、每季＝3、每半年＝6、每年＝12）、「依據」。查不到的欄位省略。
- 服務品質保證類內容（持續遵守的標準或事件發生才啟動的時限，例如資安事件知悉後1小時內通報、程式異動前填變更申請單、不適任人員接獲通知後7日內更換、病毒碼即時更新）：沒有固定的履約時間，仍各列一筆，類型「工作項目」，只寫「期限規則」，不要自行假設「期限」或「推算日期」，並加上 "品保":true；承辦人會在寫入前逐項決定是否保留。
- 其他一次性或不定期的工作（例如營運持續演練、培訓班次），各一筆，類型「工作項目」。
3. 日期一律西元 YYYY-MM-DD。
- 契約明定日期、或可由決標日依規則算出的，填「期限」；「期限規則」寫契約原文的期限寫法，例如「決標次日起30工作天內」。
- 沒有固定日期、要等前一步完成才知道的（各期款、保固保證金等），填「推算日期」，並在「推算依據」寫算法，例如「第2期交付（2026-08-31）＋機關審核15工作天＋付款15工作天」。
- 「期限」與「推算日期」只填一個；都算不出來就都填 null，期限規則照寫原文。
- 工作天扣除週六日與台灣國定假日。
- 起算天數：「自○○日起N天（日曆天或工作天）」＝○○日當天算第1天，例如決標日12/11、決標日起3天＝12/13；「○○次日起N天」＝次日算第1天，例如決標次日起3天＝12/14。工作天也照這個數法，只數工作天。
- 期限遇假日延後一天，又遇假日再延一天，直到不是假日；「期限」「推算日期」填順延後的日期，備註寫原本算出的日期與順延（成果繳交項目名稱括號仍寫原本的日期）。有做假設就寫在「備註」。
4. 期款金額與經費科目只取自經費分析表（優規的議定價格例外，取自議定項目）；經費分析表沒有就填 null，不要用比例自行換算（可在備註寫契約上的比例）。「查驗付款」「驗收付款」的「付款條件」寫契約要點，並寫明完成哪幾期工作，例如「完成第1、2期工作（含應交付文件），經機關審核同意」。保證金的金額可寫在項目名稱與「金額」。
5. 「依據」寫出處，例如「契約第5條(一)」「需求說明書伍、二」。
6. 只整理文件裡有的內容，不要捏造。文件之間有衝突、看不清楚或你不確定的地方，寫進 notes（每則一句，寫明要承辦人確認什麼）。
7. 文件索引（之後調閱佐證、組付款簽附件用）：契約與需求說明書（RFP）每一個檔各輸出一行 index。PDF 檔的文字裡有「〔第N頁〕」標記，表示接下來的內容在該檔第 N 頁；「頁」一律用這個標記的頁碼，不要用文件上印的頁碼，跨頁寫「6-7」，不連續用逗號，例如「6-7,12」。Word 檔沒有標記，只寫條次，不寫頁。部分契約條文為節省篇幅已刪掉，找不到的項目寫條次即可或不列，不要猜頁碼。
- 契約要標：契約基本資訊（案名、契約編號、立約雙方、契約總價所在處）、履約標的、契約價金、付款辦法（分期付款的條件與比例）、履約期限、驗收、保證金、逾期違約金、保固、契約變更。
- RFP 要標：封面與目錄（封面到目錄最後一頁，簽主驗附 RFP 簡版用）、計畫範圍、工作項目、交付項目與期程（查核點）、人員資格、服務水準、驗收、保固服務。
- 「條次」契約寫「第5條」「第5條(一)」，RFP 寫章節編號，例如「伍、二」。

輸出格式：每行一個完整的 JSON 物件，物件內不換行，不要程式碼區塊，不要其他文字。依序輸出：
第一行案件資料：{"case":{"案件全名":string,"契約編號":string,"廠商":string,"契約總價":number,"履約起":"YYYY-MM-DD","履約迄":"YYYY-MM-DD","決標日":"YYYY-MM-DD","契約生效日":"YYYY-MM-DD","起算點":"決標日"或"契約生效日"或"指定日期","指定起算日":"YYYY-MM-DD","起算規定":string}}（決標日、契約生效日只填文件或承辦人提供的日期，不要自行推算，但契約寫「契約自決標之日起生效」時決標日填契約生效日；指定起算日只在起算點是指定日期時填）
第二行保固判斷：{"warranty":{"有保固":boolean,"期間":string,"保固月數":number,"保證金":number,"發還天數":number,"發還規定":string,"發還依據":string,"保固範圍":string,"保固義務":string,"定期工作":[{"名稱":string,"每幾個月":number,"依據":string}],"依據":string,"理由":string}}
接著每個契約檔與 RFP 檔各一行文件索引：{"index":{"文件":"契約"或"RFP","檔名":string,"標記":[{"名稱":string,"條次":string,"頁":string}]}}
接著每個項目一行：{"項目":string,"類型":string,"依據":string,"期限規則":string,"期限":"YYYY-MM-DD","推算日期":"YYYY-MM-DD","推算依據":string,"付款條件":string,"金額":number,"經費科目":string,"備註":string,"品保":boolean}
要寫進 notes 的事項各一行：{"note":string}
全部輸出完，最後一行：{"end":true}
值為 null 或空字串的欄位一律省略，不要寫出來；文字欄位盡量精簡；字串內不要用半形雙引號。

=== 文件 ===
\`;
  const body=docs=>docs.map(d=>\`\\n【\${LABEL[d.kind]}】\${d.name}\\n\${d.text}\\n\`).join("");
  let p=head+body(docs);const LIMIT=200000;let trimmed=false;
  if(bytes(p)>LIMIT){
    trimmed=true;
    docs.forEach(d=>{if(d.kind!=="budget")d.text=d.text.split("\\n").filter(l=>KEY.test(l)||PAGE.test(l)||/^第[一二三四五六七八九十]+條/.test(l)).join("\\n")});
    p=head+body(docs);
    while(bytes(p)>LIMIT){const big=docs.filter(d=>d.kind!=="budget").sort((a,b)=>b.text.length-a.text.length)[0];if(!big||big.text.length<2000)break;big.text=big.text.slice(0,Math.floor(big.text.length*0.85))+"\\n（以下因篇幅省略）";p=head+body(docs)}
  }
  return {prompt:p,trimmed,size:bytes(p)};
}
const TYPES=new Set(["交付項目","里程碑","付款期","工作項目"]);
let ctl=null;
const logEl=$("parse-log");
function log(text,cls){const li=document.createElement("li");li.textContent=text;if(cls)li.className=cls;logEl.append(li);logEl.hidden=false;return li}

function parseLines(text){
  const out={case:null,warranty:null,items:[],notes:[],indexes:[],end:false,bad:[]};
  const lines=text.split("\\n").map(l=>l.trim().replace(/,$/,"")).filter(l=>l.startsWith("{"));
  lines.forEach((l,i)=>{
    let o;try{o=JSON.parse(l)}catch(e){if(i<lines.length-1||/\\}\\s*$/.test(l))out.bad.push(l);return}
    if(o.end)out.end=true;else if(o.case)out.case=o.case;else if(o.warranty)out.warranty=o.warranty;else if(o.index&&typeof o.index==="object")out.indexes.push(o.index);else if(o.note)out.notes.push(o.note);else if(o["項目"])out.items.push(o);
  });
  if(!out.items.length){
    try{const o=JSON.parse(text.slice(text.indexOf("{"),text.lastIndexOf("}")+1));if(Array.isArray(o.items)){out.items=o.items;out.case=o.case||null;out.notes=Array.isArray(o.notes)?o.notes:[];out.end=true;out.bad=[]}}catch(e){}
  }
  return out;
}
const MAX_ROUNDS=5;
async function runParse(prompt,prog){
  const res={case:null,warranty:null,items:[],notes:[],indexes:[]},seen=new Set(),bad=[];let chars=0;
  for(let round=0;round<MAX_ROUNDS;round++){
    const input=round?prompt+\`\\n\\n=== 接續 ===\\n上一次回覆因長度限制中斷。下列項目已經輸出，不要重複，也不要再輸出 case、warranty 與 index 那幾行：\\n\${res.items.map(x=>"- "+x["項目"]).join("\\n")}\\n請依同樣格式從下一筆接著輸出，全部輸出完以 {"end":true} 結束。\`:prompt;
    ctl=new AbortController();
    const {text}=await sample(input,{modelTier:"complex",signal:ctl.signal,onText:({text})=>prog(chars+text.length,round)});
    ctl=null;chars+=text.length;
    const p=parseLines(text);
    if(p.case&&!res.case)res.case=p.case;
    if(p.warranty&&!res.warranty)res.warranty=p.warranty;
    p.indexes.forEach(x=>{const k=str(x["文件"])+"|"+str(x["檔名"]);if(!res.indexes.some(y=>str(y["文件"])+"|"+str(y["檔名"])===k))res.indexes.push(x)});
    res.notes.push(...p.notes);bad.push(...p.bad);
    const fresh=p.items.filter(x=>{const k=str(x["項目"]);if(seen.has(k))return false;seen.add(k);return true});
    res.items.push(...fresh);
    if(p.end){
      if(bad.length)res.notes.push(\`有 \${bad.length} 行回覆格式有誤沒有寫入，請核對是否遺漏：\`+bad.map(l=>(l.match(/"項目"\\s*:\\s*"([^"]*)/)||[,l.slice(0,40)])[1]).join("、"));
      return res;
    }
    if(!fresh.length)throw new Error(\`國網 AI 的回覆無法辨識，尚未寫入 試算表。回覆開頭：\${text.slice(0,80)}\`);
  }
  throw new Error(\`國網 AI 分 \${MAX_ROUNDS} 段仍未整理完（已有 \${res.items.length} 項），尚未寫入 試算表。請只保留契約、需求說明書與經費分析表後重試。\`);
}

function genWarranty(w,notes){
  if(!w||w["有保固"]!==true)return [];
  const base={依據:"",期限規則:"",期限:null,推算日期:null,推算依據:"",付款條件:"",金額:null,經費科目:"",備註:"",品保:false};
  let M=Math.round(Number(w["保固月數"]));
  if(!(M>0)){M=12;notes.push("契約看不出保固期長度，保固列先以 1 年（12 個月）產生，請確認。")}

  const out=[];
  (Array.isArray(w["定期工作"])?w["定期工作"]:[]).forEach(t=>{
    const name=str(t&&t["名稱"]).replace(/^保固(服務)?[：:]\\s{0,}/,""),f=Math.round(Number(t&&t["每幾個月"]));
    if(!name)return;
    if(!(f>0)){notes.push(\`保固期間的「\${name}」看不出頻率，沒有產生逐次項目，請確認。\`);return}
    for(let k=1;k*f<=M;k++)out.push({...base,項目:\`保固：\${name} 第\${k}次\`,類型:"工作項目",依據:str(t["依據"]),推算依據:\`保固起算日所在月＋\${k*f-1}個月，取月底\`});
  });

  const memo=[str(w["保固範圍"])&&\`保固範圍：\${str(w["保固範圍"])}\`,str(w["保固義務"])&&\`保固義務：\${str(w["保固義務"])}\`].filter(Boolean).join("；");
  out.push({...base,項目:"保固：保固期滿",類型:"里程碑",依據:str(w["依據"]),期限規則:str(w["期間"]),推算依據:\`保固起算日＋\${M}個月－1日\`,備註:memo});
  const d=Math.round(Number(w["發還天數"]));
  out.push({...base,項目:"保固：退還保固保證金",類型:"里程碑",依據:str(w["發還依據"])||str(w["依據"]),期限規則:str(w["發還規定"]),金額:numOk(w["保證金"]),推算依據:d>0?\`保固期滿＋\${d}日\`:""});
  if(!(d>0))notes.push("看不出保固期滿後幾日內發還保固保證金，「保固：退還保固保證金」不會自動算日期，請確認。");
  return out;
}


const needsReview=x=>!isWarranty(x.項目)&&(x.品保||(x.類型==="工作項目"&&!x.期限&&!x.推算日期&&!/^\\s*第\\s*(\\d+|[一二三四五六七八九十]+)\\s*期/.test(x.項目)&&!/第\\s*\\d+\\s*次/.test(x.項目)));

const KW=[["二次審查","二次審查不會併入審查"],["二次繳交","不會被當成二次繳交"],["審查","不會被當成審查步驟"],["查驗付款","不會被當成付款步驟"],["簽主驗","不會併入「驗收」"],["辦驗收","保固起算日會算不出來"],["驗收紀錄","不會併入「驗收」"],["繳納保固金","不會併入「付款及繳納保固金」"],["簽付款","不會併入「付款」"],["通知付款","不會併入「付款」"],["保固：","不會歸到保固服務"]];
const kwOf=s=>KW.filter(([k])=>s.includes(k)&&!(k==="審查"&&s.includes("二次審查")));
const warnOf=x=>{if(!x.orig)return "";const miss=kwOf(x.orig).filter(([k])=>!x.項目.includes(k));return miss.map(([k,t])=>\`少了「\${k}」：\${t}\`).join("；")};
const preOf=s=>(s.match(/^第\\d+期[：:]/)||[""])[0];
const RTYPES=["交付項目","工作項目","付款期","里程碑"];
const groupOf=x=>{const k=stageKey({name:x.項目,type:x.類型,pay:x.付款條件||"",date:x.期限||x.推算日期||""});return k==="?"?"交付項目":k};
let rid=0;
function warText(w,items){
  const war=items.filter(x=>isWarranty(x.項目));
  if(!w)return war.length?"保固：國網 AI 沒有給出保固判斷，但整理出保固項目，請確認。":"保固：國網 AI 沒有給出保固判斷，也沒有整理出保固項目，請確認契約是否有保固。";
  if(w["有保固"]===true)return \`保固：有\${str(w["期間"])?\`（\${str(w["期間"])}）\`:""}\${str(w["依據"])?\`，依據 \${str(w["依據"])}\`:""}\${str(w["理由"])?\`。\${str(w["理由"])}\`:""}\`;
  return \`保固：沒有，不建立保固服務階段\${str(w["理由"])?\`。\${str(w["理由"])}\`:""}\`;
}
function renderReview(){
  const P=PF.parsed,items=P.items;
  const order=[];items.forEach(x=>{const g=groupOf(x);if(!order.includes(g))order.push(g)});
  const first=[...order],rank=g=>g==="履約保證金"?0:/^第\\d+期$/.test(g)?1000+ +g.match(/\\d+/)[0]:g==="保固服務"?99999:5000+first.indexOf(g);
  order.sort((a,b)=>rank(a)-rank(b));
  $("rv-items").innerHTML=order.map((g,gi)=>\`<div class="rv-grp" style="--cc:var(\${g==="保固服務"?"--c6":\`--c\${(gi%5)+1}\`})"><div class="rv-gh"><b>\${esc(g)}</b><button class="link" type="button" data-add="\${esc(g)}">＋ 新增</button></div>\`+items.filter(x=>groupOf(x)===g).map(x=>{
    const pre=preOf(x.項目),wn=warnOf(x),d=x.期限||x.推算日期||"",amtOn=x.類型==="付款期"||x.金額!=null;
    const why=wn?\`<span class="why">\${esc(wn)}<button class="link" type="button" data-undo="\${x.id}">還原名稱</button></span>\`
      :x.rev?\`<span class="why">\${x.skip?"沒有明確履約時間，不寫入":"沒有明確履約時間"}<button class="link" type="button" data-skip="\${x.id}">\${x.skip?"改為寫入":"不寫入"}</button></span>\`
      :x.skip?\`<span class="why">不寫入<button class="link" type="button" data-skip="\${x.id}">改為寫入</button></span>\`:"";
    return \`<div class="rv-row\${wn||x.rev?" flag":""}\${x.skip?" off":""}" data-id="\${x.id}">
      <span>\${pre?\`<span class="nmf"><span class="pre">\${esc(pre)}</span><input type="text" data-k="rest" value="\${esc(x.項目.slice(pre.length))}" aria-label="項目名稱"></span>\`:\`<input type="text" data-k="項目" value="\${esc(x.項目)}" aria-label="項目名稱">\`}\${why}</span>
      <span><select data-k="類型" aria-label="類型">\${RTYPES.map(t=>\`<option\${t===x.類型?" selected":""}>\${t}</option>\`).join("")}</select></span>
      <span class="dcell"><input type="date" data-k="date" value="\${esc(d)}" aria-label="日期">\${d?\`<span class="kind\${x.期限?" due":""}" title="\${esc(x.期限?x.期限規則:x.推算依據)}">\${x.期限?"期限":"推算"}</span>\`:""}</span>
      <span class="amt">\${amtOn?\`<input type="number" data-k="金額" value="\${x.金額??""}" aria-label="金額">\`:""}</span>
      <span class="c"><button class="rv-del" type="button" data-del="\${x.id}" aria-label="刪除 \${esc(x.項目)}">×</button></span>
    </div>\`}).join("")+"</div>").join("");
  renderStats();
}
function renderStats(){
  const items=PF.parsed.items,on=items.filter(x=>!x.skip),total=Number($("b-total").value)||0;
  const pay=on.filter(x=>x.類型==="付款期").reduce((s,x)=>s+(Number(x.金額)||0),0),warn=items.filter(x=>warnOf(x)).length;
  const fmt=n=>n?Number(n).toLocaleString("en-US"):"—";
  $("rv-stats").innerHTML=\`<div><small>契約總價</small><b>\${fmt(total)}</b></div><div><small>付款合計</small><b class="\${total&&pay!==total?"warn":""}">\${fmt(pay)}</b></div><div><small>寫入</small><b>\${on.length}</b></div><div><small>不寫入</small><b>\${items.length-on.length}</b></div>\${warn?\`<div><small>名稱警告</small><b class="warn">\${warn}</b></div>\`:""}\`;
  $("cfm-ok").textContent=\`確認寫入 \${on.length} 項\`;
}
$("rv-items").addEventListener("change",e=>{
  const row=e.target.closest("[data-id]"),k=e.target.dataset.k;if(!row||!k)return;
  const x=PF.parsed.items.find(y=>y.id==row.dataset.id),v=e.target.value;
  if(k==="rest")x.項目=preOf(x.項目)+v.trim();
  else if(k==="項目")x.項目=v.trim();
  else if(k==="類型")x.類型=v;
  else if(k==="金額")x.金額=v===""?null:Number(v);
  else if(k==="date"){if(x.期限)x.期限=v||null;else x.推算日期=v||null}
  renderReview();
});
$("rv-items").addEventListener("click",e=>{
  const items=PF.parsed.items,byId=a=>items.find(y=>y.id==a);
  const sk=e.target.closest("[data-skip]");if(sk){const x=byId(sk.dataset.skip);x.skip=!x.skip;renderReview();return}
  const un=e.target.closest("[data-undo]");if(un){const x=byId(un.dataset.undo);x.項目=x.orig;renderReview();return}
  const d=e.target.closest("[data-del]");if(d){PF.parsed.items=items.filter(y=>y.id!=d.dataset.del);renderReview();return}
  const a=e.target.closest("[data-add]");
  if(a){
    const g=a.dataset.add,idx=items.map(groupOf).lastIndexOf(g);
    const x={id:++rid,項目:/^第\\d+期$/.test(g)?g+"：":g==="保固服務"?"保固：":"",類型:/^第\\d+期$/.test(g)?"交付項目":g==="履約保證金"?"里程碑":"工作項目",依據:"",期限規則:"",期限:null,推算日期:null,推算依據:"",付款條件:"",金額:null,經費科目:"",備註:"承辦人於新案解析時新增",品保:false,orig:"",skip:false,rev:false};
    items.splice(idx+1,0,x);renderReview();
    const inp=document.querySelector(\`#rv-items [data-id="\${x.id}"] input[type=text]\`);if(inp)inp.focus();
  }
});
$("b-total").addEventListener("input",()=>{if(PF.parsed)renderStats()});
let ctlStopped=false;
$("parse-stop").addEventListener("click",()=>{ctlStopped=true;if(ctl)ctl.abort()});

$("parse-form").addEventListener("submit",async ev=>{
  ev.preventDefault();if(PF.busy||PF.written)return;
  const hint=$("parse-hint");hint.hidden=true;
  const fail=m=>{hint.textContent=m;hint.hidden=false};
  if(!mcp)return fail("這個檢視讀不到 試算表，請重新整理頁面。");
  if(!sample)return fail("這個檢視不能使用 國網 AI 解析，請重新整理頁面。");
  const name=$("new-name").value.trim(),vendor=$("new-vendor").value.trim();
  $("new-name").classList.toggle("bad",!name);$("new-vendor").classList.toggle("bad",!vendor);
  if(!name||!vendor){(name?$("new-vendor"):$("new-name")).focus();$("ps1").scrollIntoView({behavior:smooth(),block:"start"});return}
  if(CASES.some(c=>c.name===name&&c.items.length))return fail(\`「\${name}」已經有契約基準，請換一個簡稱。\`);
  const files=PF.files.filter(f=>!["none","unknown",""].includes(f.kind));
  if(!files.some(f=>f.kind==="contract"))return fail("請放入契約檔案。");
  const award=$("award-date").value;
  PF.busy=true;PF.parsed=null;ctlStopped=false;renderFiles();$("ps3").hidden=true;$("ps4").hidden=true;$("parse-stop").hidden=false;pSteps();
  pxStart();
  let phase="read";
  try{
    const docs=[],metas=[];
    for(let i=0;i<files.length;i++){
      const f=files[i];pxSet(2+12*i/files.length,"讀取文件");
      const raw=await fileText(f.file,f.kind);const text=clean(raw,f.kind);
      if(f.kind==="contract"||f.kind==="rfp")metas.push({kind:f.kind,name:f.name,ext:f.ext,pages:(raw.match(/〔第\\d+頁〕/g)||[]).length,toc:f.kind==="contract"&&f.ext==="pdf"?articleToc(raw):[]});
      if(text.length<50)throw new Error(\`「\${f.name}」讀不到文字（可能是掃描影像），請改用可選取文字的檔案\`);
      docs.push({kind:f.kind,name:f.name,text});
    }
    const {prompt,trimmed}=buildPrompt(docs,award);
    phase="sample";pxSet(15,"國網 AI 解析中");
    const PH=[[0,"抽出交付項目"],[40,"整理付款期"],[62,"保證金與保固"],[80,"推算日期"]];
    const res=await runParse(prompt,(chars,round)=>{const p=15+80*(1-Math.exp(-chars/9000));pxSet(p,(round?\`第 \${round+1} 段・\`:"")+PH.reduce((a,x)=>p>=x[0]?x[1]:a,""))});
    const parsed=(res&&Array.isArray(res.items)?res.items:[]).map(x=>{
      const due=isoOk(x["期限"]);const est=due?null:isoOk(x["推算日期"]);
      return {項目:str(x["項目"]),類型:TYPES.has(str(x["類型"]))?str(x["類型"]):"工作項目",依據:str(x["依據"]),期限規則:str(x["期限規則"]),期限:due,推算日期:est,推算依據:str(x["推算依據"]),付款條件:str(x["付款條件"]),金額:numOk(x["金額"]),經費科目:str(x["經費科目"]),備註:str(x["備註"]),品保:x["品保"]===true};
    }).filter(x=>x.項目);
    if(!parsed.length)throw new Error("國網 AI 沒有整理出任何項目，請確認上傳的是契約文件");
    const notes=(res&&Array.isArray(res.notes)?res.notes:[]).map(str).filter(Boolean);
    if(trimmed)notes.unshift("文件較長，只保留了與期限、付款、交付有關的段落，請特別核對是否有遺漏。");
    const gen=genWarranty(res.warranty,notes);
    if(gen.length){

      const extra=[];for(let i=parsed.length-1;i>=0;i--)if(/^\\s*保固/.test(parsed[i].項目)){extra.unshift(parsed[i]);parsed.splice(i,1)}
      const ex=gen.find(x=>x.項目==="保固：保固期滿");
      if(extra.length&&ex){ex.備註=[ex.備註,...extra.map(x=>\`\${x.項目.replace(/^\\s*保固(服務)?\\s*[：:]?\\s{0,}/,"")}\${x.期限規則?\`（\${x.期限規則}）\`:""}\`)].filter(Boolean).join("；");notes.push(\`國網 AI 另外列了 \${extra.length} 項保固事項，已併進「保固：保固期滿」的備註。\`)}
      parsed.push(...gen);
    }

    const docIndex=buildDocIndex(metas,res.indexes||[]);
    docIndex.forEach(d=>{if(!d.標記.length)notes.push(\`\${d.類別}「\${d.檔名}」沒有整理出文件索引的標記，之後組附件時可能要自己找頁數。\`);else if(d.格式!=="pdf")notes.push(\`\${d.類別}「\${d.檔名}」是 Word 檔，文件索引只記條次沒有頁數；要依頁數截取附件，請改上傳 PDF 重新解析。\`)});
    const hasWar=res.warranty?res.warranty["有保固"]===true:parsed.some(x=>isWarranty(x.項目));
    const items=parsed.map(x=>{const rev=needsReview(x);return {...x,id:++rid,orig:x.項目,rev,skip:isWarranty(x.項目)?!hasWar:rev&&!/^\\s*優規/.test(x.項目)}});
    pxSet(100,"完成");pxStop();
    PF.parsed={items,warranty:res.warranty,case:(res&&res.case)||{},notes,docIndex,files:files.map(f=>f.file)};

    const cs=PF.parsed.case,ex=(emptyCase(name)||{}).raw||{};
    $("b-full").value=ex["案件全名"]||str(cs["案件全名"]);$("b-no").value=ex["契約編號"]||str(cs["契約編號"]);
    $("b-total").value=ex["契約總價"]||numOk(cs["契約總價"])||"";
    $("b-start").value=day(ex["date:履約期間:start"])||isoOk(cs["履約起"])||"";$("b-end").value=day(ex["date:履約期間:end"])||isoOk(cs["履約迄"])||"";
    $("b-award").value=day(ex["date:決標日:start"])||isoOk(cs["決標日"])||isoOk($("award-date").value)||"";$("b-eff").value=day(ex["date:契約生效日:start"])||isoOk(cs["契約生效日"])||"";
    $("b-kind").value=ex["起算點"]||(["決標日","契約生效日","指定日期"].includes(cs["起算點"])?cs["起算點"]:"");$("b-fix").value=day(ex["date:指定起算日:start"])||isoOk(cs["指定起算日"])||"";
    $("b-rule").value=ex["起算規定"]||str(cs["起算規定"]);$("b-fix-f").hidden=$("b-kind").value!=="指定日期";
    $("rv-war").textContent=warText(res.warranty,parsed);
    $("notes-list").innerHTML=notes.map(n=>\`<li>\${esc(n)}</li>\`).join("");$("rv-notes-h").textContent=\`國網 AI 待確認 \${notes.length} 則\`;$("rv-notes").hidden=!notes.length;
    renderReview();
    PF.busy=false;$("parse-stop").hidden=true;renderFiles();
    setTimeout(()=>{$("pf-px").hidden=true;pShow("ps3")},500);
  }catch(e){
    ctl=null;pxStop();$("pf-px").hidden=true;
    fail(ctlStopped?"已停止。":!(e&&e.code)?((e&&e.message)||"發生錯誤"):phase==="sample"?sampleErr(e):errText(e));
  }finally{if(PF.busy){PF.busy=false;$("parse-stop").hidden=true;renderFiles()}pSteps()}
});

$("cfm-ok").addEventListener("click",async ()=>{
  if(!PF.parsed||PF.busy||PF.written)return;
  const items=PF.parsed.items.filter(x=>!x.skip&&x.項目);
  if(!items.length){toast("沒有要寫入的項目");return}
  const name=$("new-name").value.trim(),newVendor=$("new-vendor").value.trim();
  const ec=emptyCase(name),target=ec?ec.url:"new";
  if(!ec&&CASES.some(c=>c.name===name))return toast(\`已經有名為「\${name}」的案件，請換一個簡稱。\`);
  const markPast=$("mark-past").checked;
  PF.busy=true;$("cfm-ok").disabled=true;
  logEl.innerHTML="";$("pf-done").hidden=true;$("pf-tree").textContent="";pShow("ps4");
  let caseUrl=target==="new"?null:target,written=0;
  try{
    const caseProps={};
    const setIf=(k,v,exist)=>{if(v!=null&&v!==""&&(exist==null||exist===""))caseProps[k]=v};
    const ex=ec?ec.raw||{}:{};
    setIf("案件全名",$("b-full").value.trim(),ex["案件全名"]);
    setIf("契約編號",$("b-no").value.trim(),ex["契約編號"]);
    setIf("契約總價",numOk($("b-total").value),ex["契約總價"]);
    setIf("廠商",newVendor,ex["廠商"]);
    const ps=isoOk($("b-start").value),pe=isoOk($("b-end").value);
    if(ps&&!ex["date:履約期間:start"]){caseProps["date:履約期間:start"]=ps;if(pe)caseProps["date:履約期間:end"]=pe;caseProps["date:履約期間:is_datetime"]=0}
    if(!ex["履約狀態"]&&pe&&pe>=TODAY)caseProps["履約狀態"]="履約中";

    [["決標日","b-award"],["契約生效日","b-eff"],["指定起算日","b-fix"]].forEach(([k,id])=>{const v=isoOk($(id).value);if(v&&!ex[\`date:\${k}:start\`]&&(k!=="指定起算日"||$("b-kind").value==="指定日期")){caseProps[\`date:\${k}:start\`]=v;caseProps[\`date:\${k}:is_datetime\`]=0}});
    setIf("起算點",$("b-kind").value,ex["起算點"]);setIf("起算規定",$("b-rule").value.trim(),ex["起算規定"]);
    const li3=log(target==="new"?\`建立案件「\${name}」\`:\`更新案件「\${name}」基本資料\`,"run");
    if(target==="new"){
      caseUrl=notionUrlIn(await notionCreate(DS_CASE_ID,{"案件":name,...caseProps}));
      if(!caseUrl)throw new Error("建立案件後讀不到案件連結，請按「重新整理」確認案件是否已建立，再重新解析");

    }else if(Object.keys(caseProps).length){
      await notionUpdate(caseUrl,caseProps);
    }
    li3.className="ok";
    const li4=log(\`寫入契約基準 0／\${items.length}\`,"run");
    const pages=items.map(x=>{
      const d=x.期限||x.推算日期;
      const p={"項目":x.項目,"類型":x.類型,"狀態":markPast&&d&&d<TODAY?"已完成":"未開始","所屬案件":[caseUrl]};
      ["依據","期限規則","推算依據","付款條件","經費科目","備註"].forEach(k=>{if(x[k])p[k]=x[k]});
      if(x.金額!=null)p["金額"]=x.金額;
      if(x.期限){p["date:期限:start"]=x.期限;p["date:期限:is_datetime"]=0}
      if(x.推算日期){p["date:推算日期:start"]=x.推算日期;p["date:推算日期:is_datetime"]=0}
      return {properties:p};
    });
    for(let i=0;i<pages.length;i+=20){
      const chunk=pages.slice(i,i+20);
      await notionCreatePages(DS_BASE_ID,chunk);
      written+=chunk.length;li4.textContent=\`寫入契約基準 \${written}／\${items.length}\`;
    }
    li4.textContent=\`寫入契約基準 \${written} 項\`;li4.className="ok";
    const li5=log("產生案件資料夾","run");
    PF.written=true;PF.caseUrl=caseUrl;
    open.add(caseUrl);saveOpen();
    LASTFILES={caseUrl,files:PF.parsed.files,index:PF.parsed.docIndex};
    await load(true);
    const c=CASES.find(x=>pid(x.url)===pid(caseUrl));
    if(c&&c.items.length){$("pf-tree").textContent=treeText(c);li5.className="ok"}
    else{li5.textContent="案件資料夾：試算表 還沒讀到新寫入的資料，稍後到案件頁按「建立案件資料夾」";li5.className=""}
    $("pf-done-t").textContent=\`「\${name}」已加入左側的案件選單\`;drawSprite($("pf-sprite2"),"a");
    $("pf-zip").hidden=!(c&&c.items.length);$("pf-done").hidden=false;
  }catch(e){
    ctl=null;
    log(!(e&&e.code)?((e&&e.message)||"發生錯誤"):errText(e),"bad");
    if(written)log(\`已寫入的 \${written} 項留在 試算表；要重來請先到 試算表 刪掉這些項目，避免重複。\`,"bad");
    else if(caseUrl&&target==="new")log("案件已建立但契約基準尚未寫入；重新解析時案件簡稱請用同一個名稱。","bad");
    if(caseUrl)load(true);
    if(!written)$("cfm-ok").disabled=false;
  }finally{PF.busy=false;pSteps()}
});

function treeText(c){
  const full=c.full||c.name,no=(String(c.no||"").match(/^[^（(\\s]+/)||[""])[0];
  const root=fitB(safeSeg(full+(no&&!full.includes(no)?no:"")),125);
  const plan=folderPlan(c,root),L=[root+"/"];
  plan.forEach(f=>{const seg=f.path.split("/");L.push("　".repeat(seg.length-1)+"├ "+seg[seg.length-1]+"/")});
  L.push("├ READ ME.docx","└ "+MAP_FILE);
  return L.join("\\n");
}
$("pf-zip").addEventListener("click",e=>{if(PF.caseUrl)downloadFolders(PF.caseUrl,e.currentTarget)});
$("pf-see").addEventListener("click",()=>{const c=CASES.find(x=>pid(x.url)===pid(PF.caseUrl));if(c)go(c.url)});
$("pf-next").addEventListener("click",()=>{
  PF.files=[];PF.parsed=null;PF.written=false;PF.caseUrl="";pastTouched=false;
  ["new-name","new-vendor","award-date"].forEach(id=>$(id).value="");$("mark-past").checked=false;
  $("cfm-ok").disabled=false;logEl.innerHTML="";$("parse-hint").hidden=true;
  ["ps3","ps4","pf-px"].forEach(id=>$(id).hidden=true);renderFiles();pSteps();
  $("ps1").scrollIntoView({behavior:smooth(),block:"start"});
});



let LASTFILES=null;




const ZIP_LIB="https:\\/\\/cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
const MAP_FILE="履約助手資料夾對照.json", NOTE_FILE="_資料夾說明.txt", INDEX_FILE="_文件索引.json";

const NAME_FILE="命名規則：七碼日期開頭的PDF才會被AI讀取.txt";
const NAME_TEXT="\\ufeff"+["這個資料夾裡，只有照下面規則命名的檔案會送 AI 判讀。","",
  "會被 AI 讀取的檔案",
  "・PDF 檔，而且檔名開頭是民國七碼日期，例如「1151202○○公司函送第1期第1次交付文件.pdf」",
  "・開頭日期寫這份公文的完成日：來函寫收文日，本機關簽寫決行日",
  "・放進資料夾後，約 10 分鐘內會自動送出判讀","",
  "AI 讀取後的效果",
  "・AI 會判斷這份是不是履約進度公文，並讀出文別、文號、主旨、要記的日期和下一步的期限",
  "・結果出現在履約助手的「進度對帳」，你確認後才寫進契約基準（填實際日期、狀態改成已完成）",
  "・AI 判讀的結果不會直接改到契約基準","",
  "會被自動略過的檔案",
  "・不是 PDF 的檔案（Word、Excel、圖片、email 原檔等）",
  "・檔名開頭不是七碼日期的 PDF，例如「期中報告.pdf」「115.12.02收文.pdf」",
  "・檔名有「附件」兩個字的檔案",
  "・放在「契約文件」資料夾裡的檔案",
  "・超過 30MB 的檔案",
  "・報告本體、email 列印這類不是公文的檔案，可以照樣放進來，只要檔名不用日期開頭，就不會送去判讀（也不會用掉判讀次數）","",
  "這個說明檔可以刪除，刪掉不影響判讀。"].join("\\r\\n");

const PATH_MAX=235, ub=s=>new TextEncoder().encode(s).length;
const fitB=(s,max)=>{if(ub(s)<=max)return s;let a=[...s];while(a.length>1&&ub(a.join("")+"…")>max)a.pop();return a.join("")+"…"};
const FW={"\\\\":"＼","/":"／",":":"：","*":"＊","?":"？",'"':"＂","<":"＜",">":"＞","|":"｜"};
const safeSeg=(s,max)=>{s=String(s||"").replace(/[\\\\\\x2F:*?"<>|]/g,c=>FW[c]).replace(/[\\u0000-\\u001f]/g,"").replace(/\\s+/g," ").trim().replace(/[. ]+$/,"");if(max&&s.length>max)s=s.slice(0,max-1)+"…";return s||"未命名"};
const dotDate=iso=>iso?\`\${+iso.slice(0,4)-1911}.\${iso.slice(5,7)}.\${iso.slice(8,10)}\`:"";
const isYo=n=>/^\\s*優規/.test(n);
const bareName=n=>n.replace(/^\\s*第\\s*(\\d+|[一二三四五六七八九十]+)\\s*期\\s*[：:]\\s{0,}/,"").replace(/^\\s*優規\\s*[：:]\\s{0,}/,"優規").replace(/\\s*[（(]\\s*(\\d{3}\\s*[\\x2F.]\\s*\\d{1,2}\\s*[\\x2F.]\\s*\\d{1,2}|\\d{3}\\s*年[^）)]*)\\s*[）)]\\s*$/,"").trim();
function folderPlan(c,root){

  const room=(parent,fix)=>Math.max(24,PATH_MAX-ub(\`\${root}/\${parent}/\`)-ub(fix)-ub("/"+NAME_FILE));
  const F=new Map(),order=[];
  const add=(path,it)=>{if(!F.has(path)){F.set(path,{path,rows:[]});order.push(path)}if(it&&!F.get(path).rows.includes(it))F.get(path).rows.push(it);return path};
  const live=c.items.filter(x=>x.st!=="chg");
  const hasWar=live.some(x=>isWarranty(x.name)||/保固保證金|保固金/.test(x.name));
  const P0="00_契約與保證金";
  add(P0+"/契約文件");add(P0+"/履約保證金");if(hasWar)add(P0+"/保固保證金");
  let top=1,lastPay="";const rest=[],war=[];

  c.stages.filter(s=>/^第\\d+期$/.test(s.name)).forEach(st=>{
    const n=+st.name.match(/\\d+/)[0],P=\`\${pad2(top++)}_第\${n}期\`;
    const own=st.items.filter(x=>x.st!=="chg"),groups=[];
    const byD=(a,b)=>(a.d||"9999").localeCompare(b.d||"9999");
    own.filter(x=>!x.other&&!stepOf(x)&&(sub(x)===1||sub(x)===6)).forEach(x=>groups.push({d:x.date||"",its:[x]}));
    groups.sort(byD);
    own.forEach(x=>{
      if(!x.other)return;
      if(isYo(x.name)&&x.date){const g=groups.filter(g=>g.d===x.date).pop();if(g)g.its.push(x);else groups.push({d:x.date,its:[x]})}
      else rest.push(x);
    });
    groups.sort(byD);

    let k=1,lastDeliv="";const dPath=new Map();
    groups.forEach(({d,its})=>{
      const title=[...new Set(its.map(x=>isYo(x.name)?bareName(x.name).replace(/\\s*第\\s*\\d+\\s*次.*$/,""):bareName(x.name)))].join("＋");
      const pre=its.some(x=>!x.other)?\`\${n}-\${k++} \`:"",suf=d?\`(\${dotDate(d)})\`:"";
      const p=add(\`\${P}/\${pre}\${fitB(safeSeg(title),room(P,pre+suf))}\${suf}\`);
      its.forEach(x=>{add(p,x);if(!x.other&&sub(x)===1)dPath.set(delivBase(x),p)});
      if(its.some(x=>!x.other&&sub(x)===1))lastDeliv=p;
    });

    own.filter(x=>!x.other&&stepOf(x)==="繳納保固金").forEach(x=>add(P0+"/保固保證金",x));
    const pay=own.filter(x=>!x.other&&!x._virt&&stepOf(x)!=="繳納保固金"&&(sub(x)===5||stepOf(x)));

    const payPath=pay.length?add(\`\${P}/\${n}-9 第\${n}期款\${pay.some(x=>/驗收付款/.test(x.name)||stepOf(x))?"驗收付款":"查驗付款"}\`):(lastDeliv||add(P));
    own.filter(x=>!x.other&&[2,3,4].includes(sub(x))).forEach(x=>add(lastDeliv||payPath,x));

    own.filter(isChain).forEach(x=>add(dPath.get(chainInfo(x).base)||lastDeliv||payPath,x));
    pay.forEach(x=>add(payPath,x));
    if(pay.length)lastPay=payPath;
  });
  c.stages.filter(s=>!/^第\\d+期$/.test(s.name)).forEach(s=>s.items.forEach(x=>{if(x.st!=="chg")rest.push(x)}));
  const series=new Map(),misc=[];
  rest.forEach(x=>{
    const n=x.name;
    if(isWarranty(n)){if(/保證金/.test(n))add(P0+"/保固保證金",x);else war.push(x);return}
    if(/保固保證金/.test(n)){add(P0+"/保固保證金",x);return}
    if(/履約保證金/.test(n)){add(P0+"/履約保證金",x);return}
    if(x.type==="里程碑"&&/決標|生效|簽約|訂約|契約/.test(n)&&!/驗收|屆滿/.test(n)){add(P0+"/契約文件",x);return}
    if(x.type==="里程碑"||x.type==="付款期"){if(lastPay)add(lastPay,x);else misc.push(x);return}
    const m=!/^\\s*第/.test(n)&&n.match(/^(.+?)\\s*第\\s*\\d+\\s*次/);
    if(m||/工作會議/.test(n)){const s=/工作會議/.test(m?m[1]:n)?"專案工作會議":m[1].trim();if(!series.has(s))series.set(s,[]);series.get(s).push(x);return}
    misc.push(x);
  });
  const byPD=(a,b)=>(placeDate(a)||"9999").localeCompare(placeDate(b)||"9999");
  [...series.keys()].sort((a,b)=>(b==="專案工作會議")-(a==="專案工作會議")).forEach(s=>{
    const P=\`\${pad2(top++)}_\${safeSeg(bareName(s),40)}\`;
    series.get(s).sort(byPD).forEach(x=>{const occ=x.name.replace(/^.*?(?=第\\s*\\d+\\s*次)/,"");add(\`\${P}/\${fitB(safeSeg(occ||x.name),room(P,""))}\`,x)});
  });
  if(misc.length){const P=\`\${pad2(top++)}_培訓與工作項目\`;misc.sort(byPD).forEach(x=>add(\`\${P}/\${fitB(safeSeg(bareName(x.name)),room(P,""))}\`,x))}
  if(hasWar){const P=\`\${pad2(Math.max(9,top))}_保固服務\`;add(P);war.forEach(x=>add(P,x))}
  return order.map(p=>F.get(p));
}
function folderRole(p){
  if(/\\x2F契約文件$/.test(p))return "契約、需求說明書（RFP）、經費分析表、價格以外議定項目等契約文件，以及契約變更的文件。";
  if(/保證金$/.test(p))return "保證金繳交、發還相關的公文與收據。";
  if(/款(查驗|驗收)付款$/.test(p))return "這一期查驗或驗收、付款的簽、函，以及發票、收據等付款文件。";
  if(/^\\d+_第\\d+期\\x2F\\d+-\\d+ /.test(p))return "這次繳交的公文與成果（各版報告），以及之後的審查、二次繳交、二次審查公文；同一次繳交的 email、表格也放這裡。";
  if(/保固服務$/.test(p))return "保固期間的維護紀錄、瑕疵修復、保固期滿與保固保證金以外的相關公文。";
  if(/專案工作會議\\x2F/.test(p))return "這次會議的開會通知、簡報、會議紀錄與紀錄簽。";
  return "這項工作的相關公文、成果與紀錄。";
}
function noteText(f){
  const L=[\`這個資料夾：\${f.path}\`,"",\`放什麼：\${folderRole(f.path)}\`];
  if(f.rows.length){L.push("","對應的契約基準：");f.rows.forEach(it=>{const d=dueText(it);L.push(\`・\${it.name}\${d?\`（\${d}）\`:""}\`)})}
  L.push("","這個說明檔是為了讓空資料夾上傳雲端硬碟時不會被略過，放進文件後可以刪除。");
  return "\\ufeff"+L.join("\\r\\n");
}
async function readmeDocx(c,plan,root,hasIdx){
  const R=(t,o)=>\`<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="標楷體"/>\${o.b?"<w:b/>":""}<w:sz w:val="\${o.sz||24}"/><w:szCs w:val="\${o.sz||24}"/></w:rPr><w:t xml:space="preserve">\${esc(t)}</w:t></w:r>\`;
  const P=(t,o={})=>\`<w:p><w:pPr><w:spacing w:after="\${o.after??120}"/>\${o.ind?\`<w:ind w:left="\${o.ind}" w:hanging="\${o.hang||0}"/>\`:""}\${o.center?'<w:jc w:val="center"/>':""}</w:pPr>\${R(t,o)}</w:p>\`;
  const W=[4300,4900];
  const cell=(t,i,head)=>\`<w:tc><w:tcPr><w:tcW w:w="\${W[i]}" w:type="dxa"/>\${head?'<w:shd w:val="clear" w:color="auto" w:fill="E2E7EF"/>':""}</w:tcPr>\${String(t||"").split("\\n").map(l=>P(l,{b:head,sz:20,after:0})).join("")}</w:tc>\`;
  const tr=(a,head)=>\`<w:tr>\${a.map((t,i)=>cell(t,i,head)).join("")}</w:tr>\`;
  const bd=["top","left","bottom","right","insideH","insideV"].map(k=>\`<w:\${k} w:val="single" w:sz="4" w:space="0" w:color="808080"/>\`).join("");
  const table=\`<w:tbl><w:tblPr><w:tblW w:w="9200" w:type="dxa"/><w:tblBorders>\${bd}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>\${W.map(w=>\`<w:gridCol w:w="\${w}"/>\`).join("")}</w:tblGrid>\${tr(["資料夾","對應的契約基準（期限）"],true)}\${plan.map(f=>{const seg=f.path.split("/");return tr(["　".repeat(seg.length-1)+seg[seg.length-1],f.rows.map(it=>{const d=dueText(it);return it.name+(d?\`（\${d}）\`:"")}).join("\\n")])}).join("")}</w:tbl>\`;
  const item=(t)=>P(t,{ind:480,hang:480});
  const body=[
    P("案件資料夾使用說明",{b:true,sz:32,center:true,after:240}),
    P(\`案件：\${c.full||c.name}\`),c.no?P(\`契約編號：\${c.no}\`):"",c.vendor?P(\`廠商：\${c.vendor}\`):"",c.period?P(\`履約期間：\${c.period}\`):"",
    P(\`產生日期：民國 \${+T.year-1911} 年 \${+T.month} 月 \${+T.day} 日（履約助手依契約基準產生）\`,{after:240}),
    P("一、放到雲端硬碟",{b:true}),
    item("1. 解壓縮後會得到「"+root+"」資料夾。"),
    item("2. 用公務帳號打開 Google 雲端硬碟，進入委外案總資料夾，把整個「"+root+"」資料夾拖進去（不要只拖裡面的子資料夾）。"),
    item("3. 每個資料夾裡的「"+NOTE_FILE+"」寫著該放哪些文件、對應哪一項契約基準；放進文件後可以刪除。"),
    P("二、使用規則",{b:true}),
    item("1. 「"+MAP_FILE+"」記錄每個資料夾對應的契約基準，履約助手靠它判斷公文屬於哪一期、哪一項，請不要刪除或修改。"),
    item("2. 放進雲端硬碟後，公務端程式約 10 分鐘內會自動登記每個資料夾。登記前請不要改名；登記後可以改名，但不要把事項資料夾搬到別期底下，也不要刪掉再重建。需要時可以在裡面再建子資料夾。"),
    item("3. 每次繳交的資料夾放該次繳交、審查、二次繳交、二次審查的公文與各版報告；「第N期款查驗付款」放查驗、付款的公文。檔名以民國七碼日期開頭的 PDF（例如「1151202○○公司函送第1期第1次交付文件.pdf」）放進來後會自動送 AI 判讀，結果出現在履約助手「進度對帳」，確認後才寫回契約基準；其他檔案（報告本體、email 列印、檔名含「附件」的檔）不送判讀，規則見各資料夾的「"+NAME_FILE+"」。「專案工作會議」各次資料夾放該次會議紀錄的核准簽，進度對帳會記下開會日期，該次會議即算完成。"),
    item("4. 契約變更後的資料夾處理方式尚未定案；在定案前，請不要自行新增或替換「"+MAP_FILE+"」。"),
    hasIdx?item("5. 「"+INDEX_FILE+"」記錄契約與需求說明書（RFP）的條文目錄，以及付款辦法、驗收、保證金、交付項目等段落在 PDF 的第幾頁，之後調閱佐證、組付款簽附件時使用，請不要刪除或修改。"):"",
    P("三、資料夾一覽",{b:true}),table,P("")
  ].join("");
  const doc=\`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http:\\/\\/schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>\${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1300" w:left="1300" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>\`;
  const z=new window.JSZip();
  z.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file("word/document.xml",doc);
  return z.generateAsync({type:"uint8array",compression:"DEFLATE"});
}
async function buildZip(c){
  await loadScript(ZIP_LIB);
  const full=c.full||c.name,no=(String(c.no||"").match(/^[^（(\\s]+/)||[""])[0];
  const root=fitB(safeSeg(full+(no&&!full.includes(no)?no:"")),125);
  const plan=folderPlan(c,root),paths=plan.map(f=>f.path);
  const mine=LASTFILES&&pid(LASTFILES.caseUrl)===pid(c.url);
  const files=mine?LASTFILES.files:[],idx=mine&&LASTFILES.index&&LASTFILES.index.length?LASTFILES.index:null;
  const zip=new window.JSZip();zip.folder(root);
  const where=new Map();
  plan.forEach(f=>{
    const dir=zip.folder(root+"/"+f.path);
    if(/\\x2F契約文件$/.test(f.path)&&files.length){files.forEach(x=>{const nm=safeSeg(x.name),ext=(nm.match(/\\.[A-Za-z0-9]{1,5}$/)||[""])[0];const fn=fitB(nm.slice(0,nm.length-ext.length),PATH_MAX-ub(\`\${root}/\${f.path}/\`)-ub(ext))+ext;where.set(x.name,f.path+"/"+fn);dir.file(fn,x)});return}
    if(!paths.some(p=>p.startsWith(f.path+"/")))dir.file(NOTE_FILE,noteText(f));
  });

  const dirs=new Set([""]);paths.forEach(p=>{const seg=p.split("/");for(let i=1;i<=seg.length;i++)dirs.add(seg.slice(0,i).join("/"))});
  dirs.forEach(d=>{if(!/(^|\\x2F)契約文件$/.test(d))zip.file(root+"/"+(d?d+"/":"")+NAME_FILE,NAME_TEXT)});
  zip.file(root+"/READ ME.docx",await readmeDocx(c,plan,root,!!idx));
  if(idx)zip.file(root+"/"+INDEX_FILE,JSON.stringify({說明:"契約與需求說明書（RFP）的文件索引：條文目錄與重要段落所在的 PDF 頁碼（不是文件上印的頁碼），調閱佐證、組付款簽附件時使用，請不要刪除或修改",版本:1,案件:c.name,案件全名:c.full,契約編號:c.no,案件連結:c.url,產生時間:nowStr(),
    文件:idx.map(d=>({類別:d.類別,檔名:d.檔名,路徑:where.get(d.檔名)||"",...Object.fromEntries(Object.entries(d).filter(([k])=>!["類別","檔名"].includes(k)))}))},null,2));
  const map={說明:"履約助手用來判斷公文屬於哪一項契約基準，請不要刪除或修改",版本:1,案件:c.name,案件全名:c.full,契約編號:c.no,案件連結:c.url,產生時間:nowStr(),根資料夾:root,
    資料夾:plan.map(f=>({路徑:f.path,契約基準:f.rows.map(it=>({項目:it.name,notion:it.url}))}))};
  zip.file(root+"/"+MAP_FILE,JSON.stringify(map,null,2));
  return {blob:await zip.generateAsync({type:"blob",compression:"DEFLATE"}),root,count:plan.length,withFiles:files.length,withIdx:!!idx};
}
async function downloadFolders(url,btn){
  const c=CASES.find(x=>pid(x.url)===pid(url));
  if(!c)return toast("找不到這個案件，請按「重新整理」後再試");
  if(!c.items.length)return toast("這個案件還沒有契約基準，請先做新案解析");
  if(!downloads)return toast("這個檢視不能下載檔案，請重新整理頁面");
  if(btn)btn.disabled=true;
  try{
    const r=await buildZip(c);
    await downloads.save({filename:safeSeg(c.name,40)+"_案件資料夾.zip",data:r.blob});
    toast(\`\${gwSavedTo==="drive"?"已建立在雲端硬碟的委外案總資料夾：":"已下載"}「\${r.root}」，共 \${r.count} 個資料夾\${r.withFiles?\`，契約文件 \${r.withFiles} 個\`:""}\${r.withIdx?"，含文件索引":""}\`);
  }catch(e){
    const code=e&&e.code;
    toast(code==="declined"?"已取消下載":code==="rate_limited"?"已經有一個下載視窗開著，請先處理那個視窗":"產生壓縮檔失敗："+((e&&e.message)||code||"未知錯誤"));
  }finally{if(btn)btn.disabled=false}
}
$("dl-zip").addEventListener("click",e=>{if(isCaseView(view))downloadFolders(view,e.currentTarget)});
logEl.addEventListener("click",e=>{const b=e.target.closest("[data-zip]");if(b){e.preventDefault();downloadFolders(b.dataset.zip,b)}});




const NT_PAGE="期程通知設定";
const NT_CH=[["email","Email 通知","到了通知日寄一封彙整信"],["calendar","Google 行事曆","在日曆的到期日建全天行程"],["notion","工作卡片","尚未接上，設定會先保存"],["line","LINE 推播","尚未接上，設定會先保存"]];


const NT_TAB="期程通知", NT_COLS=10;
let ntSynced="", ntSyncing=false, ntSyncMsg="";
function ntRows(){
  const cfg=NT.cfg;if(!cfg)return [];
  const out=[];
  CASES.forEach(c=>{
    const cid=pid(c.url);
    c.items.forEach(it=>{
      if(it.st==="done"||it.st==="chg"||it.actual||!it.date)return;
      const when=k=>{const ch=cfg.channels[k];if(!ch||!ch.on)return "";if(!ch.allCases&&!ch.cases.some(x=>x.id===cid))return "";const t=ch.types[it.type];return t&&t.on?addDays(it.date,-t.days):""};
      const em=when("email"),ca=when("calendar");
      if(em||ca)out.push([pid(it.url),c.name,it.name,it.type,it.date,it.kind==="期"?"期限":"推算",em,ca,it.url]);
    });
  });
  return out.sort((a,b)=>a[4].localeCompare(b[4])||a[1].localeCompare(b[1]));
}
async function ntSheetSync(force){
  if(!mcp||!NT.cfg||!casesReady||ntSyncing)return;
  const rows=ntRows(),ch=NT.cfg.channels,dest=[ch.email.on?ch.email.to||"":"",ch.calendar.on?ch.calendar.calId||"":""],key=JSON.stringify([rows,dest]);
  if(!force&&key===ntSynced)return;
  ntSyncing=true;
  try{
    const had=(await sheetValues(\`\${NT_TAB}!A:A\`)).length;
    const stamp=nowStr(),vals=[["契約基準ID","案件","項目","類型","基準日","日期種類","Email通知日","行事曆通知日","資料連結","網頁更新時間"],...rows.map(x=>[...x,stamp])];
    while(vals.length<had)vals.push(Array(NT_COLS).fill(""));
    await sheetWrite(\`通知設定!A1:B3\`,[["項目","值"],["Email收件人",dest[0]],["日曆ID",dest[1]]]);
    await sheetWrite(\`\${NT_TAB}!A1:J\${vals.length}\`,vals);
    ntSynced=key;ntSyncMsg=\`已同步到試算表「\${NT_TAB}」：\${rows.length} 項（\${stamp.slice(11)}）\`;
  }catch(e){ntSyncMsg="同步到試算表失敗："+sheetErrText(e)}
  finally{ntSyncing=false;const el=$("nt-sync");if(el)el.textContent=ntSyncMsg}
}
async function ntAfterLoad(){
  if(!NT.cfg&&NT.state!=="loading")await ntLoad();
  ntSheetSync(false);
}
const NT_TYPES=[["交付項目",14],["付款期",7],["里程碑",7],["工作項目",3]];

const NT_EG={交付項目:"成果繳交、二次繳交",付款期:"查驗付款、簽付款",里程碑:"保證金、保固期滿",工作項目:"審查、會議、優規"};
const NT_HEAD="這一頁由履約助手網頁的「設定期程通知」自動寫入，請不要手動修改下面的設定內容。要改設定請到網頁操作。";
const NT={cfg:null,state:"idle",err:"",dirty:false,busy:false};
const ntChDefault=()=>({on:false,allCases:true,cases:[],types:Object.fromEntries(NT_TYPES.map(([t,d])=>[t,{on:t!=="工作項目",days:d}]))});
function ntNorm(o){
  const cfg={version:1,updated:String((o&&o.updated)||""),channels:{}};
  NT_CH.forEach(([k])=>{
    const d=ntChDefault(),s=(o&&o.channels&&o.channels[k])||{};
    d.on=!!s.on;d.allCases=s.allCases!==false;
    if(k==="email")d.to=String(s.to||"").trim();
    if(k==="calendar")d.calId=String(s.calId||"").trim();
    d.cases=Array.isArray(s.cases)?s.cases.filter(x=>x&&x.id).map(x=>({id:String(x.id),name:String(x.name||"")})):[];
    NT_TYPES.forEach(([t])=>{const st=s.types&&s.types[t];if(st){d.types[t].on=!!st.on;const n=Math.round(+st.days);if(n>=0&&n<=365)d.types[t].days=n}});
    cfg.channels[k]=d;
  });
  return cfg;
}
function ntParse(t){
  for(const s of [t,t.replace(/\\\\"/g,'"').replace(/\\\\\\\\/g,"\\\\")]){
    const i=s.indexOf('{"version"');if(i<0)continue;
    const j=s.indexOf("\`\`\`",i),body=j>0?s.slice(i,j):s.slice(i);
    try{return JSON.parse(body.slice(0,body.lastIndexOf("}")+1))}catch(e){}
  }
  return null;
}
async function ntLoad(){
  if(!mcp){NT.state="err";NT.err="這個檢視讀不到 試算表，請重新整理頁面。";renderNotify();return}
  NT.state="loading";renderNotify();
  try{
    const o=ntParse(await notionText(NT_PAGE));
    if(!o){NT.state="err";NT.err="讀到 試算表「期程通知設定」頁，但看不懂裡面的設定內容。為了不蓋掉原有設定，先不開放修改。";renderNotify();return}
    NT.cfg=ntNorm(o);NT.dirty=false;NT.state="ok";
    await ntLoadCals();
  }catch(e){NT.state="err";NT.err=errText(e).replace(/，?(稍後)?再?按「重新整理」。?$/,"。")}
  renderNotify();
}
const ntMailsOk=s=>String(s||"").split(",").map(x=>x.trim()).filter(Boolean).every(x=>/^[^@\\s,]+@[^@\\s,]+\\.[^@\\s,]+$/.test(x));

async function ntLoadCals(){
  NT.cals=[];NT.calsNote="";
  try{
    const v=await sheetValues("通知設定!A1:C300"),i=v.findIndex(x=>/^可用日曆/.test(String(x[0]||"")));
    if(i>=0){NT.calsNote=String((v[i]||[])[2]||"").replace(/^權限｜?/,"");NT.cals=v.slice(i+1).filter(x=>x[1]).map(x=>({name:String(x[0]||x[1]),id:String(x[1]).trim(),role:String(x[2]||"")}))}
  }catch(e){NT.calsNote="讀不到日曆清單："+sheetErrText(e)}
}
async function ntSave(){
  if(NT.busy||!NT.cfg||!mcp)return;
  const a=document.activeElement;if(a&&a.dataset&&(a.dataset.nt==="to"||a.dataset.nt==="calId"))a.blur();
  if(!ntMailsOk(NT.cfg.channels.email.to)){toast("Email 收件信箱格式看起來不對，請檢查後再儲存");return}
  NT.busy=true;ntStatus();
  const o=tp(new Date()),prev=NT.cfg.updated;
  NT.cfg.updated=\`\${o.year}-\${o.month}-\${o.day} \${o.hour}:\${o.minute}\`;
  try{
    await notionReplace(NT_PAGE,NT_HEAD+"\\n\\n\`\`\`json\\n"+JSON.stringify(NT.cfg)+"\\n\`\`\`");
    NT.dirty=false;toast("期程通知設定已儲存");ntSheetSync(true);
  }catch(e){NT.cfg.updated=prev;toast("儲存失敗："+errText(e))}
  finally{NT.busy=false;ntStatus()}
}
function ntStatus(){
  const b=$("nt-save");
  b.disabled=NT.busy||!NT.dirty;b.textContent=NT.busy?"儲存中…":"儲存設定";
  const u=NT.cfg&&NT.cfg.updated;
  $("nt-stat").textContent=NT.busy?"":NT.dirty?"有尚未儲存的變更":u?\`設定都已儲存（\${roc(u.slice(0,10))} \${u.slice(11)}），有修改時「儲存設定」才能按\`:"還沒有儲存過設定";
}
function renderNotify(){
  const box=$("nt-list");
  if(NT.state==="err"){box.innerHTML=\`<div class="state err">\${esc(NT.err)} <button class="link" type="button" data-nt-reload>重新讀取</button></div>\`;$("nt-foot").hidden=true;return}
  if(NT.state!=="ok"){box.innerHTML='<div class="state">正在讀取通知設定…</div>';$("nt-foot").hidden=true;return}
  $("nt-foot").hidden=false;
  const live=CASES.map(x=>({id:pid(x.url),name:x.name})),known=new Set(live.map(x=>x.id));
  box.innerHTML=NT_CH.map(([k,name,desc],i)=>{
    const c=NT.cfg.channels[k],sel=new Set(c.cases.map(x=>x.id));
    const chips=[...live,...c.cases.filter(x=>!known.has(x.id))].map(x=>\`<label class="nt-chip"><input type="checkbox" data-nt="case" data-ch="\${k}" data-id="\${esc(x.id)}" data-name="\${esc(x.name)}"\${sel.has(x.id)?" checked":""}><span>\${esc(x.name||"（未命名案件）")}</span></label>\`).join("");
    const types=NT_TYPES.map(([t])=>{const s=c.types[t];return \`<div class="nt-type\${s.on?"":" off"}"><label class="check"><input type="checkbox" data-nt="type" data-ch="\${k}" data-type="\${t}"\${s.on?" checked":""}><span>\${t}<small class="nt-eg">\${NT_EG[t]||""}</small></span></label><label class="nt-days">提前 <input type="number" min="0" max="365" step="1" inputmode="numeric" value="\${s.days}" data-nt="days" data-ch="\${k}" data-type="\${t}"\${s.on?"":" disabled"} aria-label="\${t}提前幾天通知"> 天通知</label></div>\`}).join("");
    const dest=k==="email"?\`<label class="field"><span>寄到哪個信箱</span><input type="text" inputmode="email" autocomplete="off" data-nt="to" data-ch="email" value="\${esc(c.to)}" placeholder="例如 name@example.gov.tw；多個信箱用逗號分隔"><small class="sub-t">留空就寄給安裝 Apps Script 的那個帳號。</small>\${c.to&&!ntMailsOk(c.to)?'<span class="hint-err">信箱格式看起來不對，請檢查。</span>':""}</label>\`
      :k==="calendar"?(NT.cals&&NT.cals.length
        ?\`<label class="field"><span>登記到哪個日曆</span><select data-nt="calId" data-ch="calendar">\${[{name:(p=>p?\`\${p.name}（主要日曆）\`:"預設日曆（安裝 Apps Script 帳號的主要日曆）")(NT.cals.find(x=>x.role==="預設日曆")),id:""},...NT.cals.filter(x=>x.role!=="預設日曆"),...(c.calId&&!NT.cals.some(x=>x.id===c.calId)?[{name:"目前設定（清單裡找不到，可能沒有編輯權限）",id:c.calId}]:[])].map(x=>\`<option value="\${esc(x.id)}"\${x.id===(NT.cals.some(y=>y.id===c.calId&&y.role==="預設日曆")?"":c.calId)?" selected":""}>\${esc(x.name)}\${x.id?\`｜\${esc(x.id)}\`:""}</option>\`).join("")}</select><small class="sub-t">清單是 Apps Script 帳號可以新增行程的日曆，每天自動更新\${NT.calsNote?\`（\${esc(NT.calsNote)}）\`:""}。沒看到的日曆，請對方把日曆共用給這個帳號，並給「變更活動」權限。</small></label>\`
        :\`<label class="field"><span>登記到哪個日曆</span><input type="text" autocomplete="off" data-nt="calId" data-ch="calendar" value="\${esc(c.calId)}" placeholder="留空＝預設日曆；或貼上日曆 ID"><small class="sub-t">安裝 Apps Script 並執行 setup 後，這裡會改成可以直接選的日曆清單。\${NT.calsNote?esc(NT.calsNote):""}</small></label>\`):"";
    const body=!c.on?"":\`<div class="card-b">
      \${dest}
      <div class="field"><span>通知哪些案件</span><div class="nt-chips"><label class="nt-chip"><input type="checkbox" data-nt="all" data-ch="\${k}"\${c.allCases?" checked":""}><span>全部案件</span></label>\${c.allCases?"":chips||'<span class="sub-t">目前沒有履約中的案件</span>'}</div>\${!c.allCases&&!c.cases.length?'<span class="hint-err">還沒有選案件，這個方式不會通知任何項目。</span>':""}</div>
      <div class="field"><span>通知哪些類型、各提前幾天</span><div class="nt-types">\${types}</div>\${NT_TYPES.some(([t])=>c.types[t].on)?"":'<span class="hint-err">還沒有選類型，這個方式不會通知任何項目。</span>'}</div>
      <div><button class="link" type="button" data-nt-copy="\${k}">把這組案件與類型設定套用到其他三種方式</button></div>
    </div>\`;
    return \`<section class="stp\${c.on?" done":""}\${i===NT_CH.length-1?" end":""}"><div class="node"><i></i></div><div class="card"><label class="card-h nt-h"><input type="checkbox" data-nt="on" data-ch="\${k}"\${c.on?" checked":""}><h3>\${name}</h3><span class="nt-desc">\${desc}</span><span class="nt-state">\${c.on?"已開啟":"未開啟"}</span></label>\${body}</div></section>\`;
  }).join("");
  ntStatus();
}
function ntOpen(){if(NT.state==="idle"||NT.state==="err")ntLoad();else renderNotify()}
$("view-notify").addEventListener("change",e=>{
  const el=e.target.closest("[data-nt]");if(!el||!NT.cfg)return;
  const d=el.dataset,c=NT.cfg.channels[d.ch];if(!c)return;
  if(d.nt==="to"||d.nt==="calId"){const v=el.value.replace(/[；;，、\\s]+/g,d.nt==="to"?",":"").replace(/^,|,$/g,"");c[d.nt]=v;el.value=v;NT.dirty=true;if(d.nt==="to")renderNotify();else ntStatus();return}
  if(d.nt==="days"){let n=Math.round(+el.value);if(!(n>=0))n=0;if(n>365)n=365;c.types[d.type].days=n;el.value=n;NT.dirty=true;ntStatus();return}
  if(d.nt==="on")c.on=el.checked;
  else if(d.nt==="all")c.allCases=el.checked;
  else if(d.nt==="case"){c.cases=c.cases.filter(x=>x.id!==d.id);if(el.checked)c.cases.push({id:d.id,name:d.name})}
  else if(d.nt==="type")c.types[d.type].on=el.checked;
  NT.dirty=true;renderNotify();
  const again=[...document.querySelectorAll(\`#nt-list [data-nt="\${d.nt}"]\`)].find(x=>x.dataset.ch===d.ch&&(x.dataset.type||"")===(d.type||"")&&(x.dataset.id||"")===(d.id||""));
  if(again)again.focus();
});
$("view-notify").addEventListener("input",e=>{if(e.target.closest('[data-nt="days"],[data-nt="to"],[data-nt="calId"]')&&NT.cfg){NT.dirty=true;ntStatus()}});
$("view-notify").addEventListener("click",e=>{
  if(e.target.closest("[data-nt-reload]")){ntLoad();return}
  const cp=e.target.closest("[data-nt-copy]");if(!cp||!NT.cfg)return;
  const src=NT.cfg.channels[cp.dataset.ntCopy];
  NT_CH.forEach(([k])=>{if(k===cp.dataset.ntCopy)return;const d=NT.cfg.channels[k];d.allCases=src.allCases;d.cases=src.cases.map(x=>({...x}));d.types=JSON.parse(JSON.stringify(src.types))});
  NT.dirty=true;renderNotify();toast("已套用到其他三種方式，各方式的開關不變");
});
$("nt-save").addEventListener("click",ntSave);






const AR_TAB="結案封存";
const AR_COL={time:"申請時間",name:"案件",full:"案件全名",no:"契約編號",url:"案件連結",files:"檔案ID",base:"契約基準ID",status:"狀態",at:"處理時間",result:"結果"};
const AR={caseUrl:"",force:false,saved:false,had:false,busy:false,log:[],cmds:[],cmdErr:"",cmdReady:false};
const arCase=()=>caseOf(AR.caseUrl)||null;
const arBaseUrls=c=>((c.raw&&c.raw.rows)||[]).map(r=>r.url).filter(Boolean);

function arSheetRows(c){
  const ids=new Set([...arBaseUrls(c).map(pid),...(c.events||[]).map(e=>pid(e.url)),pid(c.url)]);
  return SROWS.filter(o=>{
    if(o.link&&ids.has(pid(o.link)))return true;
    if(o.cand&&(String(o.cand).match(/https?:\\x2F\\x2F\\S+/g)||[]).some(u=>ids.has(pid(u))))return true;
    if(o.okCase)return o.okCase===c.no||o.okCase===c.name;
    return matchCase(o)===c;
  });
}
function arChecks(c){
  const open_=c.items.filter(i=>i.st!=="done"&&i.st!=="chg");
  const pending=arSheetRows(c).filter(isTodo);
  const evOpen=(c.events||[]).filter(e=>e.open);
  const out=[
    {ok:!open_.length,t:open_.length?\`契約基準還有 \${open_.length} 項沒完成：\${open_.slice(0,6).map(i=>i.name).join("、")}\${open_.length>6?"…":""}\`:\`契約基準 \${c.items.length} 項都已完成或已變更\`},
    {ok:!pending.length,t:pending.length?\`進度對帳還有 \${pending.length} 份這個案件的公文待確認\`:"進度對帳沒有這個案件待確認的公文"},
    {ok:!evOpen.length,t:evOpen.length?\`契約外事項還有 \${evOpen.length} 件進行中：\${evOpen.map(e=>e.name).join("、")}\`:\`契約外事項\${(c.events||[]).length?"都已結案":"沒有紀錄"}\`}
  ];
  if(!sheetReady)out.push({ok:false,t:"還沒讀到工作橋接表，無法確認進度對帳與要清除的公文列，請到首頁按「重新讀取」"});
  return out;
}
const arCmdOf=c=>AR.cmds.find(x=>pid(x.url)===pid(c.url)&&x.status!=="失敗");
async function arReadTab(){
  const t=sheetObjects(await sheetValues(\`\${AR_TAB}!A1:J\`),AR_COL);
  if(t.head.indexOf(AR_COL.url)<0)throw new Error(\`工作橋接表沒有「\${AR_TAB}」分頁，或第一列的欄名被改掉了。\`);
  return {head:t.head,rows:t.rows.filter(o=>o.url||o.name),len:t.len};
}
async function arLoadCmds(){
  if(!mcp)return;
  try{const t=await arReadTab();AR.cmds=t.rows;AR.cmdErr="";AR.cmdReady=true}
  catch(e){AR.cmdErr=e&&e.code?sheetErrText(e):((e&&e.message)||"讀不到結案封存紀錄")}
  ARCH_IDS=new Set(AR.cmds.flatMap(x=>x.files.split(/\\s+/).filter(Boolean)));
  if(view==="archive")arRender();
}
async function arOpen(){arRender();await arLoadCmds();if(!sheetReady)syncLoad()}
function arRender(){
  const box=$("ar-body");if(!box)return;
  arRenderCmds();
  if(!casesReady){box.innerHTML=\`<div class="state\${notionErr?" err":""}">\${esc(notionErr||"正在讀取案件…")}</div>\`;return}
  const c=arCase(),dis=AR.busy?" disabled":"";
  const sel=\`<select data-ar="case"\${dis}>\${opt("","選擇要結案封存的案件",!c)}\${CASES.map(x=>opt(x.url,\`\${x.name}\${x.no?"｜"+x.no:""}｜\${x.status[0]}\`,x.url===AR.caseUrl)).join("")}</select>\`;
  let s1="",s2="",s3="",ok1=false,ok2=false;
  if(c){
    const chk=arChecks(c),allOk=chk.every(x=>x.ok);ok1=allOk||AR.force;
    s1=\`<ul class="ar-chk">\${chk.map(x=>\`<li class="\${x.ok?"ok":"bad"}">\${esc(x.t)}</li>\`).join("")}</ul>\${allOk?"":\`<label class="check"><input type="checkbox" data-ar="force"\${AR.force?" checked":""}\${dis}><span>我知道還有沒辦完的事，仍要結案封存</span></label>\`}\`;
    ok2=AR.saved||AR.had;
    s2=\`<p class="sub-t">結案總表（Excel）有案件資料、契約基準全部列、契約外事項與紀錄、進度對帳過的公文清單、期程通知紀錄。下載後請放進案件資料夾的根目錄，清除後這份表就是這個案件唯一的完整紀錄。</p>
      <div class="btns"><button class="btn\${AR.saved?" ghost":""}" type="button" data-ar-act="xlsx"\${!ok1||AR.busy?" disabled":""}>\${AR.saved?"再下載一次":"下載結案總表"}</button></div>
      \${AR.saved?\`<div class="s-done">已下載結案總表，請放進案件資料夾。</div>\`:\`<label class="check"><input type="checkbox" data-ar="had"\${AR.had?" checked":""}\${!ok1||AR.busy?" disabled":""}><span>我之前已經下載過這個案件的結案總表</span></label>\`}\`;
    const cmd=arCmdOf(c),files=arSheetRows(c).length,base=arBaseUrls(c).length,evs=(c.events||[]).length;
    const ntOn=NT.cfg?NT_CH.filter(([k])=>NT.cfg.channels[k].cases.some(x=>x.id===pid(c.url))).length:0;
    s3=\`<ul class="ar-del">
        <li>試算表 契約基準 \${base} 列、契約外事項 \${evs} 件、委外案件「\${esc(c.name)}」這一列（搬到試算表的「垃圾桶」分頁）</li>
        <li>期程通知設定：\${NT.cfg?(ntOn?\`拿掉 \${ntOn} 種通知方式裡勾選的這個案件\`:"沒有個別勾選這個案件，不用改"):"開始清除時會讀取並拿掉這個案件"}</li>
        <li>試算表「履約紀錄專用」這個案件的公文 \${files} 列、「通知紀錄」這個案件的列，以及公務端的送件紀錄、資料夾登記、判讀結果（由公務帳號的 Apps Script 刪除，刪了不能還原）\${cmd?\`<br><b>已經送出過申請（\${esc(cmd.status||"待處理")}），這次不會重複送</b>\`:""}</li>
        <li>案件資料夾與裡面的檔案：不動</li></ul>
      <label class="field"><span>確認：輸入案件簡稱「\${esc(c.name)}」</span><input type="text" data-ar="confirm" autocomplete="off" placeholder="\${esc(c.name)}"\${!ok1||!ok2||AR.busy?" disabled":""}></label>
      <div class="btns"><button class="btn danger" type="button" data-ar-act="clear" disabled>清除這個案件的資料</button></div>\`;
  }
  const log=AR.log.length?\`<ul class="log">\${AR.log.map(x=>\`<li class="\${x.cls||""}">\${esc(x.t)}</li>\`).join("")}</ul>\`:"";
  box.innerHTML=stepCard(1,"選擇案件並檢查",\`<label class="field"><span>案件</span>\${sel}</label>\${s1}\`,!!c&&ok1,!c||!ok1)
    +(c?stepCard(2,"下載結案總表",s2,ok1&&ok2,ok1&&!ok2):"")
    +(c?stepCard(3,"清除資料",s3+log,false,ok1&&ok2,true):log?stepCard(3,"清除資料",log,true,false,true):"");
}
function arRenderCmds(){
  const el=$("ar-cmds");if(!el)return;
  if(AR.cmdErr){el.innerHTML=\`<div class="state err">\${esc(AR.cmdErr)}</div>\`;return}
  if(!AR.cmds.length){el.innerHTML="";return}
  el.innerHTML=\`<h3 style="margin:0 0 8px;font-size:17px">封存紀錄</h3><div class="ar-box"><div class="ar-row h"><span>申請時間</span><span>案件</span><span>公務端</span><span>結果</span></div>\${[...AR.cmds].reverse().map(x=>\`<div class="ar-row"><span class="num">\${esc(x.time)}</span><span>\${esc(x.name)}\${x.no?\`<small class="sub-t"> \${esc(x.no)}</small>\`:""}</span><span>\${esc(x.status||"待處理")}</span><span>\${esc(x.result||(x.status==="已完成"?"":"公務帳號的 Apps Script 每 10 分鐘處理一次"))}</span></div>\`).join("")}</div>\`;
}

async function arXlsx(c){
  await loadScript(LIB.xlsx);
  const X=window.XLSX,wb=X.utils.book_new(),raw=c.raw||{},R=v=>v?rocS(day(v)):"";
  const add=(name,aoa,w)=>{const ws=X.utils.aoa_to_sheet(aoa);if(w)ws["!cols"]=w.map(n=>({wch:n}));X.utils.book_append_sheet(wb,ws,name)};
  const rows=raw.rows||[],stg=new Map(),ord=new Map();let k=0;
  c.stages.forEach(s=>s.items.forEach(it=>{stg.set(it.url,s.name);ord.set(it.url,k++)}));
  const sorted=[...rows].sort((a,b)=>(ord.has(a.url)?ord.get(a.url):1e9)-(ord.has(b.url)?ord.get(b.url):1e9));
  const fileIds=new Set(arSheetRows(c).map(o=>o.id).filter(Boolean)),baseIds=new Set(rows.map(r=>pid(r.url)));
  add("案件資料",[["欄位","內容"],["案件",c.name],["案件全名",c.full],["契約編號",c.no],["廠商",c.vendor],["契約總價",c.amount??""],["履約期間",c.period],["履約狀態",raw["履約狀態"]||""],["結案封存日",rocS(TODAY)],["契約基準",\`\${rows.length} 列\`],["契約外事項",\`\${(c.events||[]).length} 件\`],["說明","履約助手結案封存時產生。試算表 與試算表裡這個案件的資料隨後清除，這份表是這個案件唯一的完整紀錄，請和案件資料夾一起保存。"]],[14,90]);
  add("契約基準",[["階段","項目","類型","狀態","期限","推算日期","實際日期","金額","付款條件","經費科目","依據","期限規則","推算依據","備註"],
    ...sorted.map(r=>[stg.get(r.url)||"（未列出）",r["項目"]||"",r["類型"]||"",r["狀態"]||"",R(r["date:期限:start"]),R(r["date:推算日期:start"]),R(r["date:實際日期:start"]),r["金額"]??"",r["付款條件"]||"",r["經費科目"]||"",r["依據"]||"",r["期限規則"]||"",r["推算依據"]||"",r["備註"]||""])],[14,44,10,8,11,11,11,12,30,14,18,26,26,50]);
  const ev=[["事件","類型","狀態","起始日","期限","關聯階段","資料夾","紀錄日期","說明","檔名"]];
  (c.events||[]).forEach(e=>{const base=[e.name,e.type,e.open?"進行中":"已結案",e.start?rocS(e.start):"",e.due?rocS(e.due):"",e.link,e.folders.join("\\n")];
    if(!e.recs.length)ev.push([...base,"","",""]);else e.recs.forEach(x=>ev.push([...base,x.date?rocS(toIso(x.date)||x.date):"",x.label,x.file]))});
  add("契約外事項",ev,[24,10,8,11,11,14,30,11,30,40]);
  let sv=[];try{sv=await sheetValues(\`\${TAB}!A1:AD\`)}catch(e){}
  const sh=(sv[0]||[]).map(s=>String(s??"").trim()),iId=sh.indexOf(COL.id);
  add("公文紀錄",[sh.length?sh:["（讀不到工作橋接表）"],...(iId<0?[]:sv.slice(1).filter(r=>fileIds.has(String(r[iId]??"").trim())))]);
  let nv=[];try{nv=await sheetValues("通知紀錄!A1:G")}catch(e){}
  const nh=(nv[0]||[]).map(s=>String(s??"").trim()),iB=nh.indexOf("契約基準ID");
  add("通知紀錄",[nh.length?nh:["（沒有通知紀錄）"],...(iB<0?[]:nv.slice(1).filter(r=>baseIds.has(String(r[iB]??"").trim())))]);
  const out=X.write(wb,{bookType:"xlsx",type:"array"});
  return new Blob([out],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
async function arDownload(btn){
  const c=arCase();if(!c)return;
  if(!downloads)return toast("這個檢視不能下載檔案，請重新整理頁面");
  if(!mcp)return toast("這個檢視讀不到 試算表 與 Google 試算表，請重新整理頁面");
  btn.disabled=true;btn.textContent="產生中…";
  try{
    const blob=await arXlsx(c);
    await downloads.save({filename:\`\${safeSeg(c.name,40)}_結案總表_\${roc(TODAY).replace(/\\x2F/g,"")}.xlsx\`,data:blob});
    AR.saved=true;toast("已下載結案總表，請放進案件資料夾");
  }catch(e){const code=e&&e.code;toast(code==="declined"?"已取消下載":code==="rate_limited"?"已經有一個下載視窗開著，請先處理那個視窗":"產生結案總表失敗："+((e&&e.message)||code||"未知錯誤"))}
  finally{arRender()}
}
async function arClear(){
  const c=arCase();if(!c||AR.busy)return;
  if(!mcp)return toast("這個檢視讀不到 試算表 與 Google 試算表，請重新整理頁面");
  if(!sheetReady)return toast("還沒讀到工作橋接表，請到首頁按「重新讀取」後再試");
  AR.busy=true;AR.log=[];
  const L=(t,cls)=>{const x={t,cls};AR.log.push(x);arRender();return x};
  const set=(x,t,cls)=>{x.t=t;x.cls=cls;arRender()};
  const name=c.name,cu=c.url,cid=pid(cu);
  try{

    const a=L("寫入「結案封存」申請給公務端","run");
    const t=await arReadTab();
    if(t.rows.some(x=>pid(x.url)===cid&&x.status!=="失敗"))set(a,"公務端申請之前已經送出，不重複寫","ok");
    else{
      const files=arSheetRows(c).map(o=>o.id).filter(Boolean),base=arBaseUrls(c).map(pid);
      const val={time:nowStr(),name,full:c.full,no:c.no,url:cu,files:files.join("\\n"),base:base.join("\\n"),status:"待處理",at:"",result:""};
      const n=t.len+1,row=t.head.map(h=>{const k=Object.keys(AR_COL).find(k=>AR_COL[k]===h);return k?String(val[k]??""):""});
      await sheetWrite(\`\${AR_TAB}!A\${n}:\${colL(t.head.length-1)}\${n}\`,[row]);
      set(a,\`已寫入公務端申請（公文 \${files.length} 列、契約基準 \${base.length} 列），公務帳號的 Apps Script 會在 10 分鐘內刪除試算表的列\`,"ok");
    }
    await arLoadCmds();

    const b=L("檢查期程通知設定","run");
    if(!NT.cfg)await ntLoad();
    if(!NT.cfg)set(b,"讀不到期程通知設定，請之後到「設定期程通知」自己取消勾選這個案件","bad");
    else if(NT.dirty)set(b,"期程通知設定有尚未儲存的修改，這次沒有動；請到「設定期程通知」取消勾選這個案件再儲存","bad");
    else{
      let n=0;NT_CH.forEach(([k])=>{const ch=NT.cfg.channels[k],before=ch.cases.length;ch.cases=ch.cases.filter(x=>x.id!==cid);n+=before-ch.cases.length});
      if(n){NT.dirty=true;await ntSave();set(b,NT.dirty?"期程通知設定沒有存成功，請到「設定期程通知」再按一次儲存":\`期程通知設定已拿掉這個案件（\${n} 處）\`,NT.dirty?"bad":"ok")}
      else set(b,"期程通知設定沒有個別勾選這個案件，不用改","ok");
    }

    const trash=async(urls,label)=>{
      const ids=[...new Set(urls.map(pid).filter(Boolean))];if(!ids.length){L(\`\${label}：沒有資料\`,"ok");return}
      const x=L(\`\${label}：搬到試算表的「垃圾桶」分頁 0／\${ids.length}\`,"run");let n=0;
      for(let i=0;i<ids.length;i+=20){const chunk=ids.slice(i,i+20);await mcp.callTool(NOTION,"notion-delete-pages",{page_ids:chunk,user_confirmed:true});n+=chunk.length;set(x,\`\${label}：搬到試算表的「垃圾桶」分頁 \${n}／\${ids.length}\`,"run")}
      set(x,\`\${label}：\${ids.length} 頁已搬到試算表的「垃圾桶」分頁\`,"ok");
    };
    await trash((c.events||[]).map(e=>e.url),"契約外事項");
    await trash(arBaseUrls(c),"契約基準");
    await trash([cu],"委外案件「"+name+"」");

    [...open].forEach(k=>{if(k===cu||k.startsWith(cu+"|"))open.delete(k)});saveOpen();
    L(\`「\${name}」的 試算表 資料已清除。試算表的列等公務端處理完，會在下面「封存紀錄」顯示已完成。\`,"ok");
    AR.caseUrl="";AR.force=false;AR.saved=false;AR.had=false;
    toast(\`「\${name}」已結案封存\`);
  }catch(e){
    L((e&&e.code?(/Sheets|試算表/.test(e.message||"")?sheetErrText(e):errText(e)):((e&&e.message)||"發生錯誤"))+"　已完成的步驟不會重做；確認問題後再按一次「清除這個案件的資料」會從沒做完的地方接著做。","bad");
  }finally{AR.busy=false;await load(true);arRender()}
}
$("view-archive").addEventListener("change",e=>{
  const f=e.target.dataset.ar;if(!f||AR.busy)return;
  if(f==="case"){AR.caseUrl=e.target.value;AR.force=false;AR.saved=false;AR.had=false;AR.log=[]}
  else if(f==="force")AR.force=e.target.checked;
  else if(f==="had")AR.had=e.target.checked;
  else return;
  arRender();
});
$("view-archive").addEventListener("input",e=>{
  if(e.target.dataset.ar!=="confirm")return;
  const c=arCase(),b=document.querySelector('#ar-body [data-ar-act="clear"]');
  if(b)b.disabled=!c||AR.busy||e.target.value.trim()!==c.name;
});
$("view-archive").addEventListener("click",e=>{
  const b=e.target.closest("[data-ar-act]");if(!b)return;
  if(b.dataset.arAct==="xlsx")arDownload(b);
  else if(b.dataset.arAct==="clear")arClear();
});









const PUB_AMT=1500000, AUD_AMT=10000000, GIANT_AMT=20000000;
const wanAmt=n=>\`新臺幣\${(n/1e4).toLocaleString("en-US")}萬元\`;
const CG_TYPE="契約變更", ORG="__ORG__";
const CG_TABLE={
  1:{t:"辦理契約變更，其變更部分之累計金額未達公告金額",sup:"採購法第13條第2項監辦規定",rec:"查核金額以上之採購，補具辦理結果之相關文件送上級機關備查（上級機關得決定免送）"},
  2:{t:"辦理契約變更，其變更部分之累計金額在公告金額以上，未達查核金額",sup:"採購法第13條第1項監辦規定",rec:"查核金額以上之採購，補具辦理結果之相關文件送上級機關備查（上級機關得決定免送）"},
  3:{t:"辦理契約變更，其變更部分之累計金額在查核金額以上",sup:"採購法第12條第1項上級機關監辦規定、第13條第1項監辦規定",rec:"（無）"},
  4:{t:"契約價金變更，原採購金額未達查核金額，契約價金於變更後達查核金額之當次變更",sup:"採購法第13條第1項監辦規定",rec:"採購法第12條第2項，補具相關文件送上級機關備查"},
  5:{t:"未達查核金額之採購，不涉及契約價金之契約變更",sup:"（無）",rec:"（無）"},
  6:{t:"查核金額以上之採購，不涉及契約價金之契約變更",sup:"上級機關另有規定者，從其規定",rec:"補具辦理結果之相關文件送上級機關備查（上級機關得決定免送）"}};
const CG_TITLES=["履約標的","契約價金","契約價金之給付條件","履約期限","其他"],CG_CN=["第一條","第二條","第三條","第四條","第五條"];
const cgLines=s=>String(s||"").split(/\\n+/).map(x=>x.trim()).filter(Boolean);
const cgNo=c=>(String(c&&c.no||"").match(/^[^（(\\s]+/)||[""])[0];
const CG={caseUrl:"",mode:"",f:null,files:[],busy:"",phase:"",err:"",draft:"",clauses:null,table:null,checks:[],evtUrl:"",recMsg:"",
  ap:{evt:"",eff:"",n:"",text:"",props:null,notes:[],log:[],busy:"",err:"",loaded:""}};
let cgFid=0;
const cgCase=()=>caseOf(CG.caseUrl)||null;
const cgEvents=c=>(c&&c.events||[]).filter(e=>e.type===CG_TYPE);
function cgNewForm(c){
  const n=cgEvents(c).length+1;
  return {n:String(n),why:"",what:"",agree:"",rel:"",extra:"",basis:"",price:"none",amt:"",prevAdd:"",prevSub:"",term:false,newEnd:""};
}
function cgResetDraft(){Object.assign(CG,{busy:"",phase:"",err:"",draft:"",clauses:null,table:null,checks:[],evtUrl:"",recMsg:""})}

function cgLevel(c,f){
  const t=Number(c.amount)||0,amt=Math.abs(Number(f.amt)||0),pa=Math.abs(Number(f.prevAdd)||0),ps=Math.abs(Number(f.prevSub)||0);
  const ch=f.price!=="none"&&amt>0;
  const add=pa+(f.price==="add"?amt:0),cum=pa+ps+(ch?amt:0),after=t+(f.price==="add"?amt:f.price==="sub"?-amt:0);
  const item=!ch?(t>=AUD_AMT?6:5):(t<AUD_AMT&&after>=AUD_AMT)?4:cum<PUB_AMT?1:cum<AUD_AMT?2:3;
  const b=t<=150000?1:t<5e6?2:t<1e7?3:4,K=150000,A=add;
  const st=b===1?(A<=K?["1.1","單位主管"]:["1.2","幕僚長"]):b===2?(A<=K?["2.1","單位主管"]:["2.2","幕僚長"])
    :b===3?(A<=K?["3.1","單位主管"]:A<PUB_AMT?["3.2","幕僚長"]:["3.3","副首長"]):(A<=K?["4.1","單位主管"]:A<PUB_AMT?["4.2","幕僚長"]:A<=5e6?["4.3","副首長"]:["4.4","首長"]);
  return {item,row:CG_TABLE[item],stage:st[0],level:st[1],bracket:["15萬元以下請購案","逾15萬元未達500萬元請購案","逾500萬元未達1,000萬元請購案","1,000萬元以上請購案"][b-1],add,cum,after,ch,amt,need22:add>=PUB_AMT};
}
function cgLevelText(L,f,N){
  const ia=N.indexOf("採購契約變更或加減價核准監辦備查規定一覽表")+1,ib=N.indexOf("機關採購分層負責表")+1;
  return \`本次契約變更\${L.ch?\`\${f.price==="add"?"加帳":"減帳"}\${twd(L.amt)}\`:"無涉及價金變更"}，依「採購契約變更或加減價核准監辦備查規定一覽表」項次\${L.item}（附件\${ia}）及本機關「機關採購分層負責表」第十階段\${L.stage}（附件\${ib}）之核准規定，由\${L.level}核定。\`;
}

function cgNames(c,f){
  return [\`\${cgNo(c)||""}契約\`,...cgLines(f.rel),...cgLines(f.extra),f.agree.trim()||"承商同意變更佐證","採購契約變更或加減價核准監辦備查規定一覽表","機關採購分層負責表","契約變更條款","契約變更對照表"];
}
function cgPrompt(c,f,L,R,docs){
  const N=cgNames(c,f),attLine="附件："+N.map((n,i)=>\`附件\${i+1}-\${n}\`).join("、");
  const line=x=>{const d=dueText(x);return \`- \${x.name}｜\${x.type}｜\${x.st==="done"?"已完成":x.st==="chg"?"已變更":"未完成"}\${d?\`｜\${d}\`:""}\${x.amt?\`｜\${money(x.amt)}\`:""}\${x.pay?\`｜付款條件：\${x.pay}\`:""}\${x.note?\`｜\${x.note}\`:""}\`};
  const stages=c.stages.map(s=>\`\${s.name}\\n\${s.items.filter(x=>x.st!=="chg").map(line).join("\\n")}\`).join("\\n");
  const no=cgNo(c)||"○○";
  return \`你是__ORG____UNIT__辦理委外案的承辦人，要辦理契約變更：擬一份「簽」，並產生「契約變更條款」與「契約變更對照表」。段落與用語照下面的規則與例稿，只換成本案事實；例稿是別案的，案名、廠商、金額、預算科目、變更原因都不可沿用。資料不足處用「○○」留空，不可捏造文號、日期、金額、契約條次。
今天是民國 \${+T.year-1911} 年 \${+T.month} 月 \${+T.day} 日。

==== 契約變更的範例 ====
\${R["契約變更"]}

==== 共通用語規則（參考） ====
\${R["共通規則"]||""}

\${MONEY_RULE}

==== 本案資料 ====
案名：\${c.full||c.name}
案號（原契約編號）：\${no}
本次契約變更編號：\${no}-\${f.n}
本次是第 \${f.n} 次契約變更
機關：\${ORG}
廠商（簡稱）：\${c.vendor||"○○"}（全名請從契約文件找，找不到寫○○）
契約價金：\${c.amount?\`\${money(c.amount)}（文字敘述寫「\${twd(c.amount)}」）\`:"○○"}
履約期間：\${c.period||"○○"}
\${startFacts(c)}
契約變更依據的條次（承辦人填）：\${f.basis.trim()||"（沒填，請從契約文件找契約價金調整、契約變更的條款；找不到寫○○）"}

==== 承辦人說明的變更 ====
變更原因：
\${f.why.trim()||"（沒填，用○○）"}
變更內容：
\${f.what.trim()||"（沒填，用○○）"}
價金：\${L.ch?\`\${f.price==="add"?"加帳":"減帳"}\${twd(L.amt)}，變更後契約價金\${twd(L.after)}\`:"不涉及契約價金總額調整"}
履約期限：\${f.term&&f.newEnd?\`變更為 \${rocS(f.newEnd)}\`:"不涉及履約期限調整"}
承商同意的佐證：\${f.agree.trim()||"（沒填，寫○○）"}
契約變更前的相關公文：\${cgLines(f.rel).join("、")||"（沒有）"}

==== 核定層級（程式依一覽表與分工表算好，簽裡照抄這一句） ====
\${cgLevelText(L,f,N)}
\${L.ch&&L.row.sup!=="（無）"?\`監辦：\${L.row.sup}；擬辦要寫依規定辦理監辦。\`:""}\${L.need22?"加帳累計在公告金額以上，說明要交代符合採購法第22條第1項哪一款。":""}

==== 目前履約情形（契約基準） ====
\${stages||"（沒有契約基準）"}

==== 原契約文件（承辦人上傳；變更前的條文從這裡照抄） ====
\${docs||"（沒有上傳。對照表的「變更前」依契約基準與承辦人說明寫，原文抄不到的地方寫○○，並列在【請承辦人確認】）"}

==== 附件名稱（固定，照抄） ====
\${attLine}
內文提到附件時寫「（附件1）」「（附件2）」等編號。

==== 契約變更條款的寫法 ====
- 固定五條，依序：第一條 履約標的、第二條 契約價金、第三條 契約價金之給付條件、第四條 履約期限、第五條 其他。
- 前言：「立契約人\${ORG}（以下簡稱機關）及廠商全名（以下簡稱承商），雙方同意依「案名（契約編號：\${no}）」（以下稱原契約）第○條及第○條等規定辦理契約變更事項，其變更條款如下(契約變更契約編號為\${no}-\${f.n})：」
- 沒有變更的條寫「原契約第○條…為…，本次變更不涉及…調整。」；有變更的寫「…詳契約變更對照表項次○。」；第一條寫「原契約文件之「契約」所載內容，其變更之履約事項如契約變更對照表（如附件）所載約定。」（變更涉及需求說明書時一併寫出）。
- 第五條由程式固定，內容隨便寫即可。

==== 契約變更對照表的寫法 ====
- 每個要變更的條文一列：契約文件（例如「契約本文」「需求說明書」）、變更前（照抄原條文，含條號與款目）、變更後（同一段條文改成變更後的內容）。條文內換行用 \\\\n。
- 不要輸出「其他項目無異動」那一列，程式會自己加。

==== 輸出格式（不要用 Markdown 符號） ====
【簽】簽的全文，一行一段：第一行就是上面的「附件：」那一行（照抄）；接著「主旨：」一段；「說明：」單獨一行，其後每項一行以「一、」開頭，子項以「(一)」開頭；「擬辦：」一行（可寫「擬辦：如奉核可，即辦理下列事項：」），其後每項一行以「一、」開頭。不要空行。
【條款】一行 JSON：{"前言":string,"條文":[{"標題":"履約標的","內容":string},{"標題":"契約價金","內容":string},{"標題":"契約價金之給付條件","內容":string},{"標題":"履約期限","內容":string},{"標題":"其他","內容":""}]}
【對照表】每列一行 JSON：{"契約文件":string,"變更前":string,"變更後":string}
【請承辦人確認】每行一件：○○留空、或你不確定需要承辦人補的地方\`;
}
function cgParse(t){
  t=String(t||"");
  const sec=k=>{const i=t.indexOf(\`【\${k}】\`);if(i<0)return "";const rest=t.slice(i+k.length+2),j=rest.search(/【(簽|條款|對照表|請承辦人確認)】/);return (j<0?rest:rest.slice(0,j)).trim()};
  const sign=(sec("簽")||t.split(/【(條款|對照表|請承辦人確認)】/)[0]).trim();
  let cl=null;const s2=sec("條款"),a=s2.indexOf("{"),b=s2.lastIndexOf("}");if(a>=0&&b>a){try{cl=JSON.parse(s2.slice(a,b+1))}catch(e){}}

  const objs=[];let buf="";
  sec("對照表").split("\\n").forEach(l=>{if(!buf&&!l.trim().startsWith("{"))return;buf=buf?buf+"\\n"+l:l.trim();try{objs.push(JSON.parse(buf.replace(/\\n/g,"\\\\n")));buf=""}catch(e){if(buf.length>20000)buf=""}});
  const rows=objs.filter(x=>x&&(x["變更前"]||x["變更後"])&&!/其他項目無異動/.test(x["契約文件"]||""));
  const checks=sec("請承辦人確認").split("\\n").map(l=>l.replace(/^[-・•\\d.、\\s]+/,"").trim()).filter(Boolean);
  return {sign,cl,rows,checks};
}
function cgFixClauses(c,f,cl){
  const no=cgNo(c)||"○○",arr=cl&&Array.isArray(cl["條文"])?cl["條文"]:[];
  const items=CG_TITLES.map((t,i)=>{const x=arr.find(y=>String(y&&y["標題"]||"").replace(/\\s/g,"")===t)||arr[i]||{};return {條:CG_CN[i],標題:t,內容:String(x["內容"]||"○○").trim()}});
  items[4].內容=\`本契約變更條款自雙方合意之日起生效，並視為原契約一部分，如與原契約條款（契約編號：\${no}）牴觸，以本契約變更條款優先適用。\`;
  const pre=String(cl&&cl["前言"]||"").trim()||\`立契約人\${ORG}（以下簡稱機關）及\${c.vendor||"○○"}（以下簡稱承商），雙方同意依「\${c.full||c.name}（契約編號：\${no}）」（以下稱原契約）第○條等規定辦理契約變更事項，其變更條款如下(契約變更契約編號為\${no}-\${f.n})：\`;
  return {前言:pre,條文:items};
}
async function cgDocsText(){
  let out="",room=150000;
  for(const x of CG.files){
    if(room<=2000)break;
    let t=await fileText(x.file,"contract");
    t=t.replace(/[ \\t　 ]+/g," ").split("\\n").map(s=>s.trim()).filter(Boolean).join("\\n");
    if(t.length<50){out+=\`\\n【\${x.name}】（讀不到文字，可能是掃描影像）\\n\`;continue}
    if(t.length>room)t=t.slice(0,room)+"\\n（以下因篇幅省略）";
    out+=\`\\n【\${x.name}】\\n\${t}\\n\`;room-=t.length;
  }
  return out.trim();
}
async function cgDraft(){
  const c=cgCase(),f=CG.f;if(!c||!f||CG.busy)return;
  cgResetDraft();
  const stop=m=>{CG.busy="";CG.phase="";CG.err=m;cgRender()};
  if(!sample)return stop("這個檢視不能使用 國網 AI 擬稿，請重新整理頁面。");
  if(!mcp)return stop("這個檢視讀不到 試算表，請重新整理頁面。");
  if(!(+f.n>0))return stop("請填第幾次契約變更。");
  if(!f.what.trim())return stop("請寫變更內容（要改契約哪些地方、改成什麼）。");
  if(f.price!=="none"&&!(Number(f.amt)>0))return stop("請填這次加帳或減帳的金額。");
  CG.busy="draft";CG.phase="讀取範例、承辦人交代與上傳的契約…";cgRender();

  let R,docs="";
  try{
    const ex=await exSync(m=>{CG.phase=m;cgRender()},["履約"]),ord=await ordLoad();
    const hit=ex.all.filter(x=>exOk(x)&&x.cat==="公文"&&/契約變更|契變/.test([x.name,x.kind,x.sit].join(" "))).sort((a,b)=>a.lv.localeCompare(b.lv)).slice(0,4);
    for(const x of hit)x._t=await exText(x);
    R={"契約變更":hit.length?hit.map(x=>\`---- \${x.lv==="01_採購單位"?"【採購單位例稿，層級最高】":"範例"}\${x.name} ----\\n\${(x._t||"").slice(0,9000)}\`).join("\\n\\n")+"\\n（範例裡〔〕是去個資拿掉的資訊；案名、廠商、金額、日期都是別案的，不可沿用）":"（還沒有契約變更的範例：依一般簽的架構與下面的資料擬）",
       "共通規則":"承辦人交代（一定遵守）：\\n"+ord.map((x,i)=>\`\${i+1}. \${x}\`).join("\\n")};
  }catch(e){return stop(engErr(e,"讀不到範例"))}
  try{docs=await cgDocsText()}catch(e){return stop((e&&e.message)||"讀不到上傳的檔案")}
  const L=cgLevel(c,f);
  CG.phase="國網 AI 正在擬稿…";cgRender();
  let last=0;
  try{
    const {text}=await sample(cgPrompt(c,f,L,R,docs),{modelTier:"complex",onText:({text})=>{CG.draft=text;const now=Date.now();if(now-last>500){last=now;const ta=document.querySelector('#cg-body [data-cg="draft"]');if(ta){ta.value=text;ta.scrollTop=ta.scrollHeight}}}});
    const p=cgParse(text);
    CG.draft=p.sign;CG.clauses=cgFixClauses(c,f,p.cl);CG.table=p.rows;CG.checks=p.checks;
    if(!p.cl)CG.checks.unshift("國網 AI 沒有給出契約變更條款，條款只有程式固定的部分，請按「重新擬稿」或自己補。");
    if(!p.rows.length)CG.checks.unshift("國網 AI 沒有給出契約變更對照表的列，請按「重新擬稿」或自己補。");
    if(!cgLines(f.rel).length)CG.checks.push("沒有填「契約變更前的相關公文」；如果有前案公文，請補進附件。");
    if(!CG.files.length)CG.checks.push("沒有上傳原契約，對照表的「變更前」不是照抄原文，請逐字核對。");
    CG.busy="";CG.phase="";cgRender();
  }catch(e){stop(sampleErr(e))}
}

const CG_F='<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="標楷體" w:cs="Times New Roman"/>';
const cgR=(t,sz,b)=>String(t??"").split("\\n").map((s,i)=>\`\${i?"<w:r><w:br/></w:r>":""}<w:r><w:rPr>\${CG_F}\${b?"<w:b/>":""}<w:sz w:val="\${sz}"/><w:szCs w:val="\${sz}"/></w:rPr><w:t xml:space="preserve">\${esc(s)}</w:t></w:r>\`).join("");
const cgP=(runs,o={})=>\`<w:p><w:pPr><w:spacing w:before="\${o.before||0}" w:after="\${o.after??120}" w:line="\${o.line||360}" w:lineRule="auto"/>\${o.left!=null?\`<w:ind w:left="\${o.left}" w:hanging="\${o.hang||0}"/>\`:""}<w:jc w:val="\${o.jc||"both"}"/></w:pPr>\${runs}</w:p>\`;
async function cgDocx(body){
  await loadScript(ZIP_LIB);
  const doc=\`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http:\\/\\/schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>\${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1200" w:bottom="1300" w:left="1200" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>\`;
  const z=new window.JSZip();
  z.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http:\\/\\/schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http:\\/\\/schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file("word/document.xml",doc);
  return z.generateAsync({type:"blob",compression:"DEFLATE",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}
function cgClauseXml(c,f,C){
  const no=cgNo(c)||"○○";
  return [cgP(cgR(\`「\${c.full||c.name}」（契約編號：\${no}-\${f.n}）\`,32,true),{jc:"center"}),cgP(cgR("契約變更條款",32,true),{jc:"center",after:240}),
    cgP(cgR(C.前言,28),{after:240}),
    ...C.條文.flatMap(x=>[cgP(cgR(\`\${x.條}　\${x.標題}\`,28,true),{after:60}),cgP(cgR(x.內容,28),{left:1120,after:200})]),
    cgP(cgR(\`中華民國 \${+T.year-1911} 年　　月　　日（本契約變更生效日）\`,28),{before:480,jc:"center"})].join("");
}
function cgTableXml(c,f,rows){
  const no=cgNo(c)||"○○",W=[700,1400,3650,3650];
  const cell=(t,i,o={})=>\`<w:tc><w:tcPr><w:tcW w:w="\${o.w||W[i]}" w:type="dxa"/>\${o.span?\`<w:gridSpan w:val="\${o.span}"/>\`:""}\${o.head?'<w:shd w:val="clear" w:color="auto" w:fill="E2E7EF"/>':""}</w:tcPr>\${cgP(cgR(t,24,o.head),{after:0,line:320,jc:o.head||i===0?"center":"left"})}</w:tc>\`;
  const bd=["top","left","bottom","right","insideH","insideV"].map(k=>\`<w:\${k} w:val="single" w:sz="4" w:space="0" w:color="000000"/>\`).join("");
  const head=\`<w:tr><w:trPr><w:tblHeader/></w:trPr>\${["項次","契約文件","變更前","變更後"].map((t,i)=>cell(t,i,{head:true})).join("")}</w:tr>\`;
  const body=rows.map((r,i)=>\`<w:tr>\${cell(String(i+1),0)}\${cell(r["契約文件"]||"",1)}\${cell(r["變更前"]||"",2)}\${cell(r["變更後"]||"",3)}</w:tr>\`).join("");
  const last=\`<w:tr>\${cell(String(rows.length+1),0)}\${cell("其他項目無異動",1,{span:3,w:W[1]+W[2]+W[3]})}</w:tr>\`;
  const tbl=\`<w:tbl><w:tblPr><w:tblW w:w="\${W.reduce((a,b)=>a+b,0)}" w:type="dxa"/><w:tblBorders>\${bd}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>\${W.map(w=>\`<w:gridCol w:w="\${w}"/>\`).join("")}</w:tblGrid>\${head}\${body}\${last}</w:tbl>\`;
  return cgP(cgR(\`「\${c.full||c.name}」第\${f.n}次契約變更（契約編號：\${no}-\${f.n}）\`,28,true),{jc:"center",after:0})+cgP(cgR("契約變更對照表",28,true),{jc:"center",after:120})+tbl+cgP("");
}
async function cgSave(kind,btn){
  const c=cgCase(),f=CG.f;if(!c||!f)return;
  if(!downloads){toast("這個檢視不能下載檔案，請重新整理頁面");return}
  const ymd=\`\${+T.year-1911}\${T.month}\${T.day}\`,base=\`\${ymd}\${safeSeg(c.name,20)}第\${f.n}次契約變更\`;
  btn.disabled=true;
  try{
    if(kind==="docx"||kind==="json"){
      const g=signParse(CG.draft);
      if(!g.secs.some(s=>s.name==="主旨")){toast("簽稿裡找不到「主旨：」，請按「重新擬稿」");return}
      if(kind==="docx")await downloads.save({filename:\`\${base}_簽.docx\`,data:await signDocx(g)});
      else await downloads.save({filename:\`\${ymd}_contract_change_sign.json\`,data:jsonBlob(signJson(g))});
    }else if(kind==="clause")await downloads.save({filename:\`\${base}_契約變更條款.docx\`,data:await cgDocx(cgClauseXml(c,f,CG.clauses))});
    else if(kind==="table")await downloads.save({filename:\`\${base}_契約變更對照表.docx\`,data:await cgDocx(cgTableXml(c,f,CG.table||[]))});
    toast("已下載");
  }catch(e){const k=e&&e.code;toast(k==="declined"?"已取消下載":k==="rate_limited"?"已經有一個下載視窗開著，請先處理那個視窗":"產生檔案失敗："+((e&&e.message)||k||"未知錯誤"))}
  finally{btn.disabled=false}
}

function cgJsonFrom(t,marker){
  for(const s of [t,t.replace(/\\\\"/g,'"').replace(/\\\\\\\\/g,"\\\\")]){
    const i=s.indexOf(marker);if(i<0)continue;
    const j=s.indexOf("\`\`\`",i),body=j>0?s.slice(i,j):s.slice(i);
    try{return JSON.parse(body.slice(0,body.lastIndexOf("}")+1))}catch(e){}
  }
  return null;
}
async function cgRecord(btn){
  const c=cgCase(),f=CG.f;if(!c||!f||!mcp)return;
  const L=cgLevel(c,f),name=\`第\${f.n}次契約變更\`,ev=cgEvents(c).find(e=>e.name===name);
  const data={用途:"契約變更",版本:1,第幾次:+f.n,契約變更編號:\`\${cgNo(c)}-\${f.n}\`,變更原因:f.why,變更內容:f.what,價金:L.ch?\`\${f.price==="add"?"加帳":"減帳"} \${L.amt}\`:"不涉及",履約期限:f.term&&f.newEnd?f.newEnd:"不涉及",
    核定:{一覽表項次:L.item,第十階段:L.stage,核定層級:L.level},條款:CG.clauses,對照表:CG.table||[]};
  const content="履約助手「契約變更」擬稿時寫入；契約變更生效後，網頁「契約變更 → 契約變更已生效」更新契約基準會讀這裡的資料，請不要修改下面的內容。\\n\\n\`\`\`json\\n"+JSON.stringify(data)+"\\n\`\`\`";
  const line=\`\${TODAY}｜擬簽（契約變更簽、條款、對照表）｜\`;
  btn.disabled=true;CG.err="";
  try{
    if(ev){
      await notionUpdate(ev.url,{"紀錄":ev.log?ev.log+"\\n"+line:line,"狀態":"進行中"});
      await notionReplace(ev.url,content);
      CG.evtUrl=ev.url;
    }else{
      const r=await notionCreate(DS_EVT_ID,{"事件":name,"類型":CG_TYPE,"狀態":"進行中","所屬案件":[c.url],"紀錄":line,"關聯階段":"契約文件",...dateProp("起始日",TODAY)},content);
      CG.evtUrl=notionUrlIn(r)||"new";
    }
    CG.recMsg=\`已記在 \${c.name} 的契約外事項「\${name}」\${ev?"（更新原有紀錄）":""}。\`;toast(CG.recMsg);load(true);
  }catch(e){CG.err=errText(e)}
  finally{btn.disabled=false;cgRender()}
}

function cgDataText(d){
  if(!d)return "";
  const L=[\`第\${d.第幾次}次契約變更（契約變更編號 \${d.契約變更編號||""}）\`,\`變更原因：\${d.變更原因||""}\`,\`變更內容：\${d.變更內容||""}\`,\`價金：\${d.價金||""}\`,\`履約期限：\${d.履約期限||""}\`];
  if(d.條款&&Array.isArray(d.條款.條文))L.push("契約變更條款：",...d.條款.條文.map(x=>\`\${x.條} \${x.標題}：\${x.內容}\`));
  (d.對照表||[]).forEach((r,i)=>L.push(\`對照表項次\${i+1}｜\${r["契約文件"]||""}\\n變更前：\${r["變更前"]||""}\\n變更後：\${r["變更後"]||""}\`));
  return L.join("\\n");
}
async function cgLoadEvt(){
  const ap=CG.ap,c=cgCase(),ev=cgEvents(c).find(e=>e.url===ap.evt);if(!ev)return;
  const m=ev.name.match(/第\\s*(\\d+)\\s*次/);if(m)ap.n=m[1];
  ap.busy="讀取這次契約變更的條款與對照表…";ap.err="";cgRender();
  try{
    const d=cgJsonFrom(await notionText(ev.url),'{"用途":"契約變更"');
    ap.text=d?cgDataText(d):"";ap.loaded=ev.url;
    if(!d)ap.err="這筆契約外事項沒有存條款與對照表（可能不是由網頁擬稿建立的），請把變更內容貼在下面，或上傳對照表的 Word 檔。";
  }catch(e){ap.err=errText(e)}
  finally{ap.busy="";cgRender()}
}
function cgApplyPrompt(c,ap,live){
  const raw=c.raw||{};
  const rows=live.map((x,i)=>\`\${i}｜\${x.name}｜\${x.type}｜\${x.st==="done"?"已完成":"未完成"}｜期限 \${x.kind==="期"?x.date:""}｜推算日期 \${x.kind==="推"?x.date:""}｜金額 \${x.amt??""}｜付款條件 \${x.pay||""}｜期限規則 \${x.rule||""}｜依據 \${x.note||""}\`);
  return \`你是政府委外案的履約管理助手。本案第 \${ap.n||"○"} 次契約變更已於 \${ap.eff} 生效（雙方合意之日）。請依下面的契約變更內容，找出 試算表「契約基準」裡要跟著修改的列。
規則：
- 只輸出受契約變更影響的列與欄位，沒受影響的不要輸出。
- 修改既有列：{"u":列號,"項目":string,"金額":number,"付款條件":string,"期限":"YYYY-MM-DD","推算日期":"YYYY-MM-DD","期限規則":string,"理由":string}，只寫有變的欄位（理由必寫，例如「對照表項次1：第1期款改為100萬元」）。
- 項目名稱是程式分組用的（「第N期：」前綴，以及成果繳交、審查、二次繳交、查驗付款、簽主驗、辦驗收、驗收紀錄、繳納保固金、簽付款、通知付款（舊名請款核銷）、「保固：」等字），除非契約變更改的就是這項工作本身，否則不要改名；要改也要保留這些字。
- 變更後不再需要的列：{"x":列號,"理由":string}（會標成「已變更」，不會刪除）。已完成的列不要標。
- 契約變更新增的工作、交付或付款：{"n":{"項目":string,"類型":"交付項目、里程碑、付款期、工作項目其中一個","期限":"YYYY-MM-DD","推算日期":"YYYY-MM-DD","金額":number,"付款條件":string,"期限規則":string,"依據":string},"理由":string}，項目命名照既有列的寫法。
- 契約總價或履約期限有變：{"case":{"契約總價":number,"履約迄":"YYYY-MM-DD"},"理由":string}，只寫有變的。
- 金額一律寫元（整數），日期一律西元。不確定、要承辦人確認的寫 {"note":string}。
- 每行一個 JSON，不換行、不要程式碼區塊、不要其他文字，最後一行 {"end":true}。

案件：\${c.full||c.name}（\${c.no||""}）
契約總價：\${c.amount??""}
履約期間：\${day(raw["date:履約期間:start"])} 至 \${day(raw["date:履約期間:end"])}

==== 契約變更內容 ====
\${ap.text}

==== 契約基準（列號｜項目｜類型｜狀態｜期限｜推算日期｜金額｜付款條件｜期限規則｜依據） ====
\${rows.join("\\n")}\`;
}
const CG_FIELDS=[["項目","name","項目"],["金額","amt","金額"],["付款條件","pay","付款條件"],["期限規則","rule","期限規則"],["期限","due","期限"],["推算日期","est","推算日期"]];
const cgShow=(k,v)=>v==null||v===""?"（空白）":k==="金額"?Number(v).toLocaleString("en-US"):/期限$|推算日期/.test(k)&&/^\\d{4}-/.test(String(v))?rocS(String(v)):String(v);
async function cgCompare(){
  const ap=CG.ap,c=cgCase();if(!c||ap.busy)return;
  ap.err="";ap.props=null;ap.notes=[];ap.log=[];
  if(!sample||!mcp){ap.err="這個檢視不能使用 國網 AI 或 試算表，請重新整理頁面。";cgRender();return}
  if(!ap.eff){ap.err="請填契約變更生效日（雙方合意之日）。";cgRender();return}
  if(!ap.text.trim()){ap.err="請貼上變更內容，或選擇一筆由網頁記錄的契約變更。";cgRender();return}
  const live=c.items.filter(x=>x.st!=="chg");
  ap.busy="國網 AI 正在比對契約基準…";cgRender();
  try{
    const {text}=await sample(cgApplyPrompt(c,ap,live),{modelTier:"complex"});
    const props=[];
    String(text||"").split("\\n").map(l=>l.trim().replace(/,$/,"")).filter(l=>l.startsWith("{")).forEach(l=>{
      let o;try{o=JSON.parse(l)}catch(e){return}
      if(o.note){ap.notes.push(String(o.note));return}
      if(o.u!=null){const it=live[+o.u];if(!it)return;
        const cur={項目:it.name,金額:it.amt,付款條件:it.pay,期限規則:it.rule,期限:it.kind==="期"?it.date:"",推算日期:it.kind==="推"?it.date:""};
        const chg=CG_FIELDS.map(([k])=>k).filter(k=>o[k]!=null&&o[k]!==""&&String(o[k])!==String(cur[k]??"")).map(k=>({k,old:cur[k],nw:k==="金額"?Number(o[k]):String(o[k])}));
        if(chg.length)props.push({kind:"u",it,chg,why:String(o["理由"]||""),on:true});return}
      if(o.x!=null){const it=live[+o.x];if(it&&it.st!=="done")props.push({kind:"x",it,why:String(o["理由"]||""),on:true});return}
      if(o.n&&o.n["項目"]){props.push({kind:"n",row:o.n,why:String(o["理由"]||""),on:true});return}
      if(o.case){const cs={};if(Number(o.case["契約總價"])>0&&Number(o.case["契約總價"])!==Number(c.amount))cs.total=Number(o.case["契約總價"]);if(isoOk(o.case["履約迄"])&&o.case["履約迄"]!==day((c.raw||{})["date:履約期間:end"]))cs.end=o.case["履約迄"];if(Object.keys(cs).length)props.push({kind:"case",cs,why:String(o["理由"]||""),on:true})}
    });
    ap.props=props;
  }catch(e){ap.err=sampleErr(e)}
  finally{ap.busy="";cgRender()}
}
async function cgApplyWrite(){
  const ap=CG.ap,c=cgCase();if(!c||!ap.props||ap.busy)return;
  const todo=ap.props.filter(p=>p.on&&!p.done);if(!todo.length){toast("沒有勾選要寫入的項目");return}
  const md=\`\${+T.month}/\${+T.day}\`,tag=\`第\${ap.n||"○"}次契約變更（\${rocS(ap.eff)}生效）\`;
  const L=(t,cls)=>{const x={t,cls};ap.log.push(x);cgRender();return x};
  ap.busy="寫入中…";ap.err="";cgRender();let n=0;
  try{
    for(const p of todo){
      if(p.kind==="u"){
        const pr={};p.chg.forEach(({k,nw})=>{if(k==="期限"||k==="推算日期"){pr[\`date:\${k}:start\`]=nw;pr[\`date:\${k}:is_datetime\`]=0}else pr[k]=nw});
        pr["備註"]=appendMemo(p.it.memo,\`\${md} \${tag}：\${p.chg.map(x=>\`\${x.k} \${cgShow(x.k,x.old)}→\${cgShow(x.k,x.nw)}\`).join("，")}\`);
        await notionUpdate(p.it.url,pr);L(\`已修改「\${p.it.name}」\`,"ok");
      }else if(p.kind==="x"){
        await notionUpdate(p.it.url,{"狀態":"已變更","備註":appendMemo(p.it.memo,\`\${md} \${tag}：\${p.why||"變更後不再適用"}\`)});L(\`已把「\${p.it.name}」標為已變更\`,"ok");
      }else if(p.kind==="n"){
        const x=p.row,pr={"項目":String(x["項目"]),"類型":TYPES.has(String(x["類型"]))?String(x["類型"]):"工作項目","狀態":"未開始","所屬案件":[c.url],"備註":\`\${tag}新增\${p.why?"："+p.why:""}\`};
        ["付款條件","期限規則","依據"].forEach(k=>{if(x[k])pr[k]=String(x[k])});if(numOk(x["金額"])!=null)pr["金額"]=numOk(x["金額"]);
        if(isoOk(x["期限"])){pr["date:期限:start"]=x["期限"];pr["date:期限:is_datetime"]=0}else if(isoOk(x["推算日期"])){pr["date:推算日期:start"]=x["推算日期"];pr["date:推算日期:is_datetime"]=0}
        await notionCreate(DS_BASE_ID,pr);L(\`已新增「\${pr["項目"]}」\`,"ok");
      }else if(p.kind==="case"){
        const pr={},raw=c.raw||{};if(p.cs.total)pr["契約總價"]=p.cs.total;
        if(p.cs.end){pr["date:履約期間:start"]=day(raw["date:履約期間:start"])||p.cs.end;pr["date:履約期間:end"]=p.cs.end;pr["date:履約期間:is_datetime"]=0}
        await notionUpdate(c.url,pr);L("已更新案件的契約總價／履約期間","ok");
      }
      p.done=true;n++;
    }
    const ev=cgEvents(c).find(e=>e.url===ap.evt);
    if(ev){const line=\`\${ap.eff}｜契約變更生效，更新契約基準 \${n} 項｜\`;await notionUpdate(ev.url,{"紀錄":ev.log?ev.log+"\\n"+line:line,"狀態":"已結案"});L(\`契約外事項「\${ev.name}」已記下生效並結案\`,"ok")}
    L(\`完成：寫入 \${n} 項。\`,"ok");toast(\`契約基準已依\${tag}更新 \${n} 項\`);
  }catch(e){L((e&&e.code?errText(e):((e&&e.message)||"發生錯誤"))+"　已寫入的項目不會重做，確認問題後再按一次會從沒做完的地方接著做。","bad")}
  finally{ap.busy="";load(true);cgRender()}
}

const cgFocus=()=>{const a=document.activeElement,b=$("cg-body");return !!(a&&b&&b.contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))};
function cgOpen(){cgRender()}
function cgRender(){
  const box=$("cg-body");if(!box)return;
  if(!casesReady){box.innerHTML=\`<div class="state\${notionErr?" err":""}">\${esc(notionErr||"正在讀取案件…")}</div>\`;return}
  const c=cgCase();
  const busy=!!(CG.busy||CG.ap.busy),dis=busy?" disabled":"";
  const sel=\`<select data-cg="case"\${dis}>\${opt("","選擇案件",!c)}\${CASES.map(x=>opt(x.url,\`\${x.name}\${x.no?"｜"+x.no:""}\`,x.url===CG.caseUrl)).join("")}</select>\`;
  let s1=\`<label class="field"><span>案件</span>\${sel}</label>\`;
  if(c){
    const evs=cgEvents(c),openN=evs.filter(e=>e.open).length;
    s1+=\`<div class="dd-opts"><button type="button" class="dd-opt" data-cg-act="mode-new"\${dis} style="\${CG.mode==="new"?"border-color:var(--accent);background:var(--accent-soft)":""}"><b>擬一次新的契約變更</b><small>填變更原因與內容，國網 AI 擬簽、契約變更條款與對照表（目前已有 \${evs.length} 次契約變更紀錄）</small></button>
      <button type="button" class="dd-opt" data-cg-act="mode-apply"\${dis} style="\${CG.mode==="apply"?"border-color:var(--accent);background:var(--accent-soft)":""}"><b>契約變更已生效，更新契約基準</b><small>雙方用印完成後，依對照表修改契約基準的金額、期限等\${openN?\`（進行中 \${openN} 件）\`:""}</small></button></div>\`;
  }
  let html=stepCard(1,"選擇案件與要辦的事",s1,!!(c&&CG.mode),!(c&&CG.mode),!(c&&CG.mode));
  if(c&&CG.mode==="new")html+=cgNewHtml(c,dis);
  if(c&&CG.mode==="apply")html+=cgApplyHtml(c,dis);
  box.innerHTML=html;
  const ta=box.querySelector('[data-cg="draft"]');if(ta&&CG.busy==="draft")ta.scrollTop=ta.scrollHeight;
}
function cgNewHtml(c,dis){
  const f=CG.f,L=cgLevel(c,f),N=cgNames(c,f),t=(k,ph,rows)=>\`<textarea data-cg="f.\${k}" rows="\${rows||3}" placeholder="\${esc(ph)}"\${dis}>\${esc(f[k])}</textarea>\`;
  const inp=(k,ph,type)=>\`<input type="\${type||"text"}" data-cg="f.\${k}" value="\${esc(f[k])}" placeholder="\${esc(ph||"")}"\${dis}>\`;
  const files=CG.files.length?\`<ul class="pf-files">\${CG.files.map(x=>\`<li class="pf-file"><span class="pf-ext \${esc(x.ext)}">\${esc(x.ext.toUpperCase())}</span><span class="pf-fn" title="\${esc(x.name)}">\${esc(x.name)}</span><span></span><button class="pf-rm" type="button" data-cg-rm="\${x.id}" aria-label="移除 \${esc(x.name)}"\${dis}>×</button></li>\`).join("")}</ul>\`:"";
  const s2=\`<div class="grid3"><label class="field"><span>第幾次契約變更</span>\${inp("n","1","number")}</label>
      <label class="field"><span>契約價金</span><select data-cg="f.price"\${dis}>\${opt("none","不涉及價金變更",f.price==="none")}\${opt("add","加帳",f.price==="add")}\${opt("sub","減帳",f.price==="sub")}</select></label>
      \${f.price!=="none"?\`<label class="field"><span>這次\${f.price==="add"?"加帳":"減帳"}金額（元）</span>\${inp("amt","例如 200000","number")}</label>\`:""}</div>
    \${+f.n>1&&f.price!=="none"?\`<div class="grid3"><label class="field"><span>以前各次契變的加帳合計（元）</span>\${inp("prevAdd","0","number")}</label><label class="field"><span>以前各次契變的減帳合計（元）</span>\${inp("prevSub","0","number")}</label></div>\`:""}
    <label class="check"><input type="checkbox" data-cg="f.term"\${f.term?" checked":""}\${dis}><span>變更履約期限</span></label>
    \${f.term?\`<label class="field"><span>變更後的履約期限</span>\${inp("newEnd","","date")}</label>\`:""}
    <label class="field"><span>變更原因</span>\${t("why","例如：年度預算刪減，本年度可支用額度減少，需將部分款項調整至116年支應",3)}</label>
    <label class="field"><span>變更內容（要改契約哪些地方、改成什麼）</span>\${t("what","例如：契約第5條第1期款改為100萬元、第2期款改為80萬5,000元、第3期款改為90萬5,000元，總價不變",4)}</label>
    <label class="field"><span>契約依據條次（選填，沒填就從上傳的契約找）</span>\${inp("basis","例如：契約第3條第3點、第17條")}</label>
    <label class="field"><span>承商同意的佐證（附件名稱）</span>\${inp("agree","例如：第4次專案工作會議紀錄")}</label>
    <label class="field"><span>契約變更前的相關公文（附件名稱，每行一份）</span>\${t("rel","例如：主計單位統刪簽及預算頁",2)}</label>
    <label class="field"><span>其他個案附件（選填，每行一份）</span>\${t("extra","例如：經費分配變更對照表",2)}</label>
    <label class="drop" for="cg-file"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg></span><span><b>上傳原契約（建議）</b><small>契約、需求說明書的 PDF 或 Word；對照表的「變更前」會照抄原文。掃描影像讀不到文字</small></span><span class="pick">選擇檔案</span><input type="file" id="cg-file" multiple accept=".pdf,.docx"\${dis}></label>
    \${files}
    <div class="acc-st">核定層級：\${esc(L.level)}核定
一覽表項次 \${L.item}：\${esc(L.row.t)}
分工表第十階段 \${L.stage}（\${esc(L.bracket)}，加帳累計 \${esc(money(L.add))}）
監辦：\${esc(L.row.sup)}；備查：\${esc(L.row.rec)}\${L.need22?"\\n加帳累計在公告金額以上，須符合採購法第22條第1項各款情形之一。":""}
<small class="sub-t">請購級距以契約價金代替；查核金額以勞務採購\${wanAmt(AUD_AMT)}、公告金額\${wanAmt(PUB_AMT)}計。核定人得視變更情節往上陳核，情形不同時請自行修改簽稿。</small></div>
    <div class="btns"><button class="btn" type="button" data-cg-act="draft"\${dis}>\${CG.draft?"重新擬稿":"國網 AI 擬稿"}</button></div>\`;
  const has=!!CG.draft&&CG.busy!=="draft";
  let html=stepCard(2,"變更內容",s2,has,!has&&!CG.busy,!(CG.busy||CG.draft||CG.err));
  if(CG.busy||CG.draft||CG.err){
    let s3="";
    if(CG.phase)s3+=\`<div class="acc-st">\${esc(CG.phase)}</div>\`;
    if(CG.draft||CG.busy==="draft")s3+=\`<label class="field"><span>簽稿（可以直接修改，下載時用這裡的內容）</span><textarea class="cg-ta" data-cg="draft"\${CG.busy?" readonly":""} aria-label="簽稿">\${esc(CG.draft)}</textarea></label>\`;
    if(has&&CG.clauses)s3+=\`<div class="field"><span>契約變更條款</span><div class="cg-pre">\${esc(\`「\${c.full||c.name}」（契約編號：\${cgNo(c)||"○○"}-\${f.n}）\\n契約變更條款\\n\${CG.clauses.前言}\\n\`+CG.clauses.條文.map(x=>\`\${x.條}　\${x.標題}\\n　　\${x.內容}\`).join("\\n"))}</div></div>\`;
    if(has)s3+=\`<div class="field"><span>契約變更對照表</span><div class="cg-tbl"><div class="cg-tr h"><span>項次</span><span>契約文件</span><span>變更前</span><span>變更後</span></div>\${(CG.table||[]).map((r,i)=>\`<div class="cg-tr"><span>\${i+1}</span><span>\${esc(r["契約文件"]||"")}</span><span>\${esc(r["變更前"]||"")}</span><span>\${esc(r["變更後"]||"")}</span></div>\`).join("")}<div class="cg-tr"><span>\${(CG.table||[]).length+1}</span><span style="grid-column:2/5">其他項目無異動</span></div></div></div>\`;
    if(has)s3+=\`<b>附件</b><ul class="acc-att">\${N.map((n,i)=>\`<li>附件\${i+1}-\${esc(n)}</li>\`).join("")}</ul>\`;
    if(has&&CG.checks.length)s3+=\`<b>請確認</b><ul class="acc-miss">\${CG.checks.map(m=>\`<li>\${esc(m)}</li>\`).join("")}</ul>\`;
    if(CG.err)s3+=\`<p class="hint-err">\${esc(CG.err)}</p>\`;
    if(has)s3+=\`<div class="btns" style="align-items:center"><button class="btn sm" type="button" data-cg-act="docx">下載簽 Word</button><button class="btn sm" type="button" data-cg-act="clause">下載契約變更條款</button><button class="btn sm" type="button" data-cg-act="table">下載契約變更對照表</button><button class="btn sm ghost" type="button" data-cg-act="json">下載公文系統 JSON</button><button class="btn sm ghost" type="button" data-cg-act="copy">複製簽稿</button></div>\`;
    html+=stepCard(3,"擬稿結果",s3,has&&!!CG.evtUrl,has&&!CG.evtUrl,!has);
  }
  if(has){
    const s4=\`\${CG.recMsg?\`<div class="s-done">\${esc(CG.recMsg)}</div>\`:\`<p class="sub-t">在 試算表「契約外事項」記一筆「第\${esc(f.n)}次契約變更」，存下條款與對照表；契約變更生效後回這裡選「契約變更已生效」，就能據此更新契約基準。</p><div class="btns"><button class="btn" type="button" data-cg-act="record"\${dis}>記錄到契約外事項</button></div>\`}
      <b>接下來</b><ul class="notes"><li>會辦秘書、政風、主計單位（附件放：\${esc(N.join("、"))}）。</li><li>奉核後，條款與對照表先由機關用印，再函請承商用印；承商回函檢送用印後的文件，雙方用印完成之日就是生效日。</li><li>生效後回到這裡選「契約變更已生效，更新契約基準」。</li><li>公文系統 JSON 還沒經過實際匯入驗證，匯入失敗請改用 Word。</li></ul>\`;
    html+=stepCard(4,"記錄與後續",s4,!!CG.evtUrl,!CG.evtUrl,true);
  }
  return html;
}
function cgApplyHtml(c,dis){
  const ap=CG.ap,evs=cgEvents(c);
  const s2=\`<div class="grid3"><label class="field"><span>哪一次契約變更</span><select data-cg="ap.evt"\${dis}>\${opt("","（沒有紀錄，自己貼變更內容）",!ap.evt)}\${evs.map(e=>opt(e.url,\`\${e.name}\${e.open?"":"（已結案）"}\`,e.url===ap.evt)).join("")}</select></label>
      <label class="field"><span>第幾次</span><input type="number" data-cg="ap.n" value="\${esc(ap.n)}"\${dis}></label>
      <label class="field"><span>生效日（雙方合意之日）</span><input type="date" data-cg="ap.eff" value="\${esc(ap.eff)}"\${dis}></label></div>
    <label class="field"><span>變更內容（選了紀錄會自動帶入條款與對照表；也可以貼上或上傳對照表）</span><textarea class="cg-ta" data-cg="ap.text" placeholder="例如：對照表項次1 契約第5條：第1期款 120萬2,000元 改為 100萬元…"\${dis}>\${esc(ap.text)}</textarea></label>
    <label class="drop" for="cg-afile"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg></span><span><b>上傳契約變更對照表（選填）</b><small>Word 或可選取文字的 PDF，內容會接在上面的變更內容後面</small></span><span class="pick">選擇檔案</span><input type="file" id="cg-afile" accept=".pdf,.docx"\${dis}></label>
    \${ap.busy&&!ap.props?\`<div class="acc-st">\${esc(ap.busy)}</div>\`:""}\${ap.err?\`<p class="hint-err">\${esc(ap.err)}</p>\`:""}
    <div class="btns"><button class="btn" type="button" data-cg-act="compare"\${dis}>國網 AI 比對契約基準</button></div>\`;
  let html=stepCard(2,"選擇契約變更、填生效日",s2,!!ap.props,!ap.props,!ap.props);
  if(ap.props){
    const lab=p=>p.kind==="u"?\`修改「\${p.it.name}」\`:p.kind==="x"?\`標為已變更「\${p.it.name}」\`:p.kind==="n"?\`新增「\${p.row["項目"]}」\`:"更新案件";
    const det=p=>p.kind==="u"?p.chg.map(x=>\`\${x.k}：\${cgShow(x.k,x.old)} → \${cgShow(x.k,x.nw)}\`).join("\\n"):p.kind==="n"?[p.row["類型"],p.row["金額"]!=null?\`金額 \${cgShow("金額",p.row["金額"])}\`:"",isoOk(p.row["期限"])?\`期限 \${rocS(p.row["期限"])}\`:isoOk(p.row["推算日期"])?\`推算 \${rocS(p.row["推算日期"])}\`:""].filter(Boolean).join("｜"):p.kind==="case"?[p.cs.total?\`契約總價：\${cgShow("金額",c.amount)} → \${cgShow("金額",p.cs.total)}\`:"",p.cs.end?\`履約期限：\${rocS(day((c.raw||{})["date:履約期間:end"])||p.cs.end)} → \${rocS(p.cs.end)}\`:""].filter(Boolean).join("\\n"):"不刪除，狀態改為「已變更」，不再計入進度";
    const list=ap.props.length?ap.props.map((p,i)=>\`<label class="cfm-i"><input type="checkbox" data-cg-prop="\${i}"\${p.on?" checked":""}\${p.done||ap.busy?" disabled":""}><span><b>\${esc(lab(p))}</b>\${p.done?"（已寫入）":""}<small style="white-space:pre-wrap">\${esc(det(p))}</small>\${p.why?\`<small>理由：\${esc(p.why)}</small>\`:""}</span></label>\`).join(""):'<div class="state">國網 AI 認為契約基準不用改。如果不對，請把變更內容寫得更具體後再比對一次。</div>';
    const s3=\`<div style="border:1px solid var(--line);border-radius:8px;overflow:hidden">\${list}</div>
      \${ap.notes.length?\`<b>國網 AI 待確認</b><ul class="acc-miss">\${ap.notes.map(m=>\`<li>\${esc(m)}</li>\`).join("")}</ul>\`:""}
      \${ap.log.length?\`<ul class="log">\${ap.log.map(x=>\`<li class="\${x.cls||""}">\${esc(x.t)}</li>\`).join("")}</ul>\`:""}
      \${ap.busy?\`<div class="acc-st">\${esc(ap.busy)}</div>\`:""}
      <div class="btns">\${ap.props.some(p=>!p.done)?\`<button class="btn" type="button" data-cg-act="apply"\${dis}>寫入勾選的 \${ap.props.filter(p=>p.on&&!p.done).length} 項</button>\`:""}</div>
      <p class="sub-t">寫入 試算表 契約基準，每列備註會記下「第N次契約變更（生效日）：原值→新值」；\${ap.evt?"選的契約外事項會記下生效並結案。":"沒有選契約外事項紀錄，不會另外記事件。"}</p>\`;
    html+=stepCard(3,"確認要改的契約基準",s3,ap.props.length>0&&ap.props.every(p=>p.done||!p.on),true,true);
  }
  return html;
}
$("view-change").addEventListener("input",e=>{
  const k=e.target.dataset.cg;if(!k)return;
  if(k==="draft"){CG.draft=e.target.value;return}
  if(k.startsWith("f.")&&CG.f&&e.target.type!=="checkbox"){CG.f[k.slice(2)]=e.target.value;return}
  if(k==="ap.text")CG.ap.text=e.target.value;
});
$("view-change").addEventListener("change",async e=>{
  const el=e.target;
  if(el.id==="cg-file"){[...el.files].forEach(f=>{const ext=(f.name.split(".").pop()||"").toLowerCase();if(!/^(pdf|docx)$/.test(ext)){toast(\`「\${f.name}」請改用 PDF 或 .docx\`);return}CG.files.push({id:++cgFid,file:f,name:f.name,ext})});el.value="";cgRender();return}
  if(el.id==="cg-afile"){const f=el.files[0];el.value="";if(!f)return;try{const t=await fileText(f,"");CG.ap.text=(CG.ap.text?CG.ap.text+"\\n\\n":"")+\`【\${f.name}】\\n\`+t.replace(/[ \\t　 ]+/g," ").split("\\n").map(s=>s.trim()).filter(Boolean).join("\\n").slice(0,60000)}catch(x){toast((x&&x.message)||"讀不到這個檔案")}cgRender();return}
  const pi=el.dataset.cgProp;if(pi!=null){const p=CG.ap.props&&CG.ap.props[+pi];if(p)p.on=el.checked;cgRender();return}
  const k=el.dataset.cg;if(!k)return;
  if(k==="case"){CG.caseUrl=el.value;CG.mode="";CG.files=[];CG.f=null;cgResetDraft();CG.ap={evt:"",eff:"",n:"",text:"",props:null,notes:[],log:[],busy:"",err:"",loaded:""};cgRender();return}
  if(k.startsWith("f.")&&CG.f){CG.f[k.slice(2)]=el.type==="checkbox"?el.checked:el.value;cgRender();return}
  if(k==="ap.evt"){CG.ap.evt=el.value;CG.ap.props=null;CG.ap.log=[];if(el.value)await cgLoadEvt();else cgRender();return}
  if(k==="ap.eff"||k==="ap.n"){CG.ap[k.slice(3)]=el.value;return}
});
$("view-change").addEventListener("click",e=>{
  const rm=e.target.closest("[data-cg-rm]");if(rm){CG.files=CG.files.filter(x=>x.id!=rm.dataset.cgRm);cgRender();return}
  const b=e.target.closest("[data-cg-act]");if(!b)return;
  const a=b.dataset.cgAct,c=cgCase();
  if(a==="mode-new"){CG.mode="new";if(!CG.f)CG.f=cgNewForm(c);cgRender();return}
  if(a==="mode-apply"){CG.mode="apply";if(!CG.ap.eff)CG.ap.eff=TODAY;const evs=cgEvents(c),o=evs.find(x=>x.open);if(o&&!CG.ap.evt){CG.ap.evt=o.url;cgLoadEvt()}else cgRender();return}
  if(a==="draft"){cgDraft();return}
  if(a==="copy"){if(navigator.clipboard)navigator.clipboard.writeText(CG.draft).then(()=>toast("已複製簽稿"),()=>toast("無法複製，請手動選取文字"));return}
  if(["docx","json","clause","table"].includes(a)){cgSave(a,b);return}
  if(a==="record"){cgRecord(b);return}
  if(a==="compare"){cgCompare();return}
  if(a==="apply"){cgApplyWrite();return}
});
["dragenter","dragover"].forEach(t=>$("view-change").addEventListener(t,e=>{if(e.target.closest(".drop"))e.preventDefault()}));
$("view-change").addEventListener("drop",e=>{const d=e.target.closest(".drop");if(!d)return;e.preventDefault();const inp=d.querySelector("input[type=file]");if(!inp||inp.disabled)return;
  const fs=[...e.dataTransfer.files];if(inp.id==="cg-file"){fs.forEach(f=>{const ext=(f.name.split(".").pop()||"").toLowerCase();if(/^(pdf|docx)$/.test(ext))CG.files.push({id:++cgFid,file:f,name:f.name,ext})});cgRender()}
  else if(fs[0]){const dt=new DataTransfer();dt.items.add(fs[0]);inp.files=dt.files;inp.dispatchEvent(new Event("change",{bubbles:true}))}});




const GW=window.GW_CFG||{};
const gwRun=(fn,...a)=>new Promise((ok,no)=>{
  try{google.script.run.withSuccessHandler(ok).withFailureHandler(e=>no({code:"tool_error",message:String((e&&e.message)||e).replace(/^(Exception|Error):\\s{0,}/,"")}))[fn](...a)}
  catch(e){no({code:"server_unavailable",message:String((e&&e.message)||e)})}
});
const gwMcp={callTool:async(server,tool,args)=>JSON.parse(await gwRun("gwCall",tool,JSON.stringify(args||{})))};


let gwSavedTo="";
async function gwToDrive(blob){
  const z=await new window.JSZip().loadAsync(blob),dirs=new Set(),files=[];
  Object.values(z.files).forEach(f=>{
    const n=f.name.replace(/\\x2F+$/,"");
    if(f.dir){dirs.add(n);return}
    files.push(f);const i=n.lastIndexOf("/");if(i>0)dirs.add(n.slice(0,i));
  });
  toast("正在雲端硬碟建立案件資料夾，請稍候…");
  const r=JSON.parse(await gwRun("gwMkTree",JSON.stringify({dirs:[...dirs].sort()})));
  if(!r.ok)return false;

  files.sort((a,b)=>(a.name.endsWith(MAP_FILE)?1:0)-(b.name.endsWith(MAP_FILE)?1:0));
  for(const f of files)await gwRun("gwPutFile",JSON.stringify({path:f.name,b64:await f.async("base64")}));
  return true;
}
const gwDownloads={save:async({filename,data})=>{
  const blob=data instanceof Blob?data:new Blob([data]);
  gwSavedTo="";
  if(GW.root&&/_案件資料夾\\.zip$/.test(filename)){
    let ok=false;
    try{ok=await gwToDrive(blob)}catch(e){toast("直接建立失敗，改成下載壓縮檔："+String((e&&e.message)||e).slice(0,80))}
    if(ok){gwSavedTo="drive";return}
  }
  const u=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=u;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),60000);
}};




const NCHC={key:"",model:"",route:"",maxTok:16000};
const gwStore={
  get(k){try{return localStorage.getItem(k)||sessionStorage.getItem(k)||""}catch(e){return ""}},
  set(k,v,keep){try{(keep?localStorage:sessionStorage).setItem(k,v);(keep?sessionStorage:localStorage).removeItem(k)}catch(e){}},
  del(k){try{localStorage.removeItem(k);sessionStorage.removeItem(k)}catch(e){}},
  kept(k){try{return !!localStorage.getItem(k)}catch(e){return false}}
};
NCHC.key=gwStore.get("gw-key");NCHC.model=gwStore.get("gw-model");NCHC.route=gwStore.get("gw-route");
const gwConnected=()=>!!(NCHC.key&&NCHC.model);
function gwHttpErr(status,body){
  const t=String(body||"");let msg=t;
  try{const d=JSON.parse(t);msg=(d.error&&(d.error.message||d.error))||d.message||t}catch(e){}
  msg=String(typeof msg==="string"?msg:JSON.stringify(msg)).slice(0,300);
  if(status===401||status===403)return {code:"nchc_error",message:\`金鑰無效或沒有使用權限（HTTP \${status}）\`};
  if(status===429)return {code:"rate_limited"};
  if((status===400||status===413)&&/context|too long|too large|maximum.*(length|token)|token.*(limit|exceed)/i.test(msg)&&!/max_tokens|max_completion/i.test(msg))return {code:"prompt_too_large",status,message:msg};
  return {code:"nchc_error",status,message:\`HTTP \${status}：\${msg}\`};
}
const gwServerErr=e=>{const m=String((e&&e.message)||e),x=m.match(/HTTP (\\d{3})：?([\\s\\S]*)/);return x?gwHttpErr(+x[1],x[2]):{code:"nchc_error",message:m.slice(0,300)}};
function sampleErr(e){
  if(e&&e.code==="nchc_error")return "國網 AI 回報錯誤："+String(e.message||"").slice(0,300);
  const m={no_key:"還沒連上國網 AI，請先輸入金鑰並選模型。",rate_limited:"國網 AI 用量已達上限，請稍後再試。",
    prompt_too_large:"內容超過這個模型的可讀長度，請減少放入的文件，或換一個可讀長度比較大的模型。",cancelled:"已停止。",
    tool_error:"公務帳號的 Apps Script 回報錯誤："+String((e&&e.message)||"").slice(0,200)}[e&&e.code];
  return m||sampleErrBase(e);
}
async function gwModelsList(key){
  if(NCHC.route!=="server"&&GW.api){
    try{
      const r=await fetch(GW.api+"/models",{headers:{Authorization:"Bearer "+key}});
      if(!r.ok)throw gwHttpErr(r.status,await r.text());
      NCHC.route="direct";return ((await r.json()).data||[]).map(m=>m.id);
    }catch(e){if(e&&typeof e.code==="string")throw e}
  }
  let ids;
  try{ids=JSON.parse(await gwRun("gwModels",key))}catch(e){throw gwServerErr(e)}
  NCHC.route="server";return ids;
}
async function gwChatDirect(body,opts){
  const r=await fetch(GW.api+"/chat/completions",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+NCHC.key},body:JSON.stringify({...body,stream:true}),signal:opts.signal});
  if(!r.ok)throw gwHttpErr(r.status,await r.text());
  if(!/event-stream/.test(r.headers.get("content-type")||"")||!r.body){
    const c=((await r.json()).choices||[])[0]||{},text=String((c.message&&c.message.content)||c.text||"");
    if(opts.onText)opts.onText({text,delta:text});
    return {text,truncated:c.finish_reason==="length"};
  }
  const rd=r.body.getReader(),dec=new TextDecoder();let buf="",text="",fin="";
  const eat=line=>{
    line=line.trim();if(!line.startsWith("data:"))return;
    const s=line.slice(5).trim();if(!s||s==="[DONE]")return;
    let d;try{d=JSON.parse(s)}catch(e){return}
    if(d.error)throw {code:"nchc_error",message:String(d.error.message||JSON.stringify(d.error)).slice(0,300)};
    const c=(d.choices||[])[0];if(!c)return;
    const t=(c.delta&&c.delta.content)||"";
    if(t){text+=t;if(opts.onText)opts.onText({text,delta:t})}
    if(c.finish_reason)fin=c.finish_reason;
  };
  for(;;){
    const {done,value}=await rd.read();if(done)break;
    buf+=dec.decode(value,{stream:true});
    let i;while((i=buf.indexOf("\\n"))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);eat(line)}
  }
  if(buf)eat(buf);
  return {text,truncated:fin==="length"};
}
async function gwChatServer(body,opts){
  const call=gwRun("gwChat",NCHC.key,JSON.stringify(body)).then(s=>JSON.parse(s),e=>{throw gwServerErr(e)});
  const sig=opts.signal;
  const d=sig?await Promise.race([call,new Promise((_,no)=>{if(sig.aborted)no({code:"cancelled"});sig.addEventListener("abort",()=>no({code:"cancelled"}),{once:true})})]):await call;
  const text=String(d.text||"");
  if(opts.onText)opts.onText({text,delta:text});
  return {text,truncated:d.finish_reason==="length"};
}

async function gwAsk(input,opts={}){
  if(!gwConnected()){gwOpenConn();throw {code:"no_key"}}
  const messages=typeof input==="string"?[{role:"user",content:input}]:input;
  for(let tries=0;;tries++){
    const body={model:NCHC.model,messages,max_tokens:NCHC.maxTok,temperature:0.2};
    try{
      if(NCHC.route!=="server"&&GW.api){
        try{return await gwChatDirect(body,opts)}
        catch(e){
          if(e&&e.name==="AbortError")throw {code:"cancelled"};
          if(e&&typeof e.code==="string")throw e;
          NCHC.route="server";
        }
      }
      return await gwChatServer(body,opts);
    }catch(e){

      const outCap=e&&e.code==="nchc_error"&&e.status===400&&/max_tokens|max_completion|output/i.test(e.message||"");
      const sumCap=e&&e.code==="prompt_too_large"&&/completion|max_tokens/i.test(e.message||"");
      if((outCap||sumCap)&&NCHC.maxTok>2048&&tries<3){NCHC.maxTok=Math.floor(NCHC.maxTok/2);continue}
      throw e;
    }
  }
}


function gwBadge(){$("gw-open").textContent=gwConnected()?\`國網版｜\${NCHC.model}\`:"國網版｜尚未連線";$("gw-open").classList.toggle("off",!gwConnected())}
function gwMsg(ok,err){$("gw-ok").textContent=ok||"";$("gw-ok").hidden=!ok;$("gw-err").textContent=err||"";$("gw-err").hidden=!err}
function gwFillModels(ids,pick){
  const sel=$("gw-model");
  sel.innerHTML=ids.length?ids.map(m=>opt(m,m,m===pick)).join(""):opt("","先按「連線測試」",true);
  sel.disabled=!ids.length;$("gw-go").disabled=!ids.length;
}
function gwOpenConn(){
  const d=$("gw-dlg");if(d.open)return;
  $("gw-key").value="";$("gw-key").placeholder=NCHC.key?"已記住金鑰；要換才需要重新輸入":"grx-…";
  $("gw-keep").checked=NCHC.key?gwStore.kept("gw-key"):true;
  gwFillModels(NCHC.model?[NCHC.model]:[],NCHC.model);$("gw-go").disabled=!gwConnected();
  $("gw-forget").hidden=!NCHC.key;gwMsg("","");
  d.showModal();
}
async function gwTest(){
  const key=$("gw-key").value.trim()||NCHC.key;
  if(!key)return gwMsg("","請輸入金鑰。");
  const b=$("gw-test");b.disabled=true;b.textContent="連線中…";gwMsg("","");
  try{
    const ids=await gwModelsList(key);
    if(!ids.length)throw {code:"nchc_error",message:"連上了，但這把金鑰沒有可用的模型"};
    gwFillModels(ids,ids.includes(NCHC.model)?NCHC.model:ids[0]);
    gwMsg(\`連線成功，可用模型 \${ids.length} 個。選好模型後按「開始使用」。\`,"");
  }catch(e){gwFillModels([],"");gwMsg("",sampleErr(e))}
  finally{b.disabled=false;b.textContent="連線測試"}
}
$("gw-open").addEventListener("click",gwOpenConn);
$("gw-close").addEventListener("click",()=>$("gw-dlg").close());
$("gw-test").addEventListener("click",gwTest);
$("gw-key").addEventListener("input",()=>{gwFillModels([],"");gwMsg("","")});
$("gw-forget").addEventListener("click",()=>{
  ["gw-key","gw-model","gw-route"].forEach(k=>gwStore.del(k));
  NCHC.key="";NCHC.model="";NCHC.route="";gwBadge();$("gw-dlg").close();toast("已忘記這台電腦的國網連線設定");
  if(typeof renderFiles==="function")renderFiles();
});
$("gw-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const key=$("gw-key").value.trim()||NCHC.key,model=$("gw-model").value,keep=$("gw-keep").checked;
  if(!key||!model)return gwMsg("","請先輸入金鑰、按「連線測試」，再選模型。");
  const b=$("gw-go"),old={key:NCHC.key,model:NCHC.model};
  b.disabled=true;b.textContent="確認模型…";gwMsg("","");
  NCHC.key=key;NCHC.model=model;
  try{

    await gwAsk("請只回答「OK」兩個字。");
    ["gw-key","gw-model","gw-route"].forEach((k,i)=>gwStore.set(k,[key,model,NCHC.route][i],keep));
    gwBadge();$("gw-dlg").close();toast(\`國網 AI 已連線（\${model}）\${keep?"，已記住這台電腦":""}\`);
    if(typeof renderFiles==="function")renderFiles();
  }catch(x){NCHC.key=old.key;NCHC.model=old.model;gwMsg("",sampleErr(x))}
  finally{b.disabled=false;b.textContent="開始使用"}
});
gwBadge();



applyView();
drawSprite($("pf-sprite"),"a");
renderFiles();
pSteps();
(async()=>{
  mcp=gwMcp;sample=gwAsk;downloads=gwDownloads;renderFiles();
  if(!gwConnected())gwOpenConn();
  if(view==="notify")ntOpen();
  if(!sample){$("parse-hint").textContent="這個檢視不能使用 國網 AI 解析，請重新整理頁面。";$("parse-hint").hidden=false;$("parse-go").disabled=true}
  if(!mcp){$("rows").innerHTML='<div class="state err">這個檢視讀不到 試算表，請重新整理頁面。</div>';$("updated").textContent="未連線";sheetErr="這個檢視讀不到 Google 試算表，請重新整理頁面。";renderSync();return}
  load(false);syncLoad();attLoad();
  if(view==="archive")arOpen();
})();
})();
</script>


</body></html>`;
