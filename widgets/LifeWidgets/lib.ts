// Shared data + helpers for the Life Widgets (Tasks + Calendar).

export const TASKS_DS = "51b8d758-deee-46a5-a775-b7a5cd5bae06" // Notion: Now / Tasks
const NV = "2025-09-03"
export const C = { bg: "#1f1f1f", row: "#262626", text: "#ececec", dim: "#8a8a8a", task: "#5b93dc", over: "#ff7369", ev: "#9085e9", evT: "#d6d1ff", hol: "#e8c98c", holDot: "#d9b26a", today: "#3987e5", left: "#9ac2ec" }
export const TOPICS: Record<string, string> = { "Finance": "$", "Code": "{ }", "Job Search": "💼", "Admin": "📄", "Health": "⚕", "Home": "⌂", "Other": "•" }
const TAGS: [RegExp, string][] = [[/^(job|work|cv|עבודה|ראיון)/i, "Job Search"], [/^(health|doc|רופא|בריאות)/i, "Health"], [/^(home|בית)/i, "Home"], [/^(code|dev|קוד)/i, "Code"], [/^(fin|money|כסף|כספים)/i, "Finance"], [/^(admin|טופס|מסמך)/i, "Admin"], [/^(other|אחר)/i, "Other"]]
// Events = big occasions only (appointments stay tasks). Holidays = holiday calendars.
const BIG = /wedding|flight|birthday|concert|party|trip|vacation|conference|festival|bar mitzvah|חתונה|חינה|טיסה|יום הולדת|יומולדת|הופעה|מסיבה|טיול|חופשה|כנס|בר מצווה|בת מצווה/i
const HOLCAL = /holiday|חגים|jewish|israel|ישראל/i
export const ICON: [RegExp, string][] = [[/wedding|חתונה|חינה/i, "💍"], [/flight|טיסה/i, "✈"], [/birthday|יום הולדת|יומולדת/i, "🎂"], [/concert|הופעה/i, "🎤"], [/party|מסיבה/i, "🎉"], [/trip|vacation|טיול|חופשה/i, "🧳"], [/mitzvah|מצווה/i, "🎊"], [/conference|כנס/i, "🎟"]]

export type Task = { id: string; n: string; due: string | null; tm: string | null; tp: string; myDay: boolean }
export type Ev = { day: string; title: string; tm: string; hol: boolean; ic: string }

export const pad = (n: number) => String(n).padStart(2, "0")
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayKey = () => ymd(new Date())
export const addDays = (k: string, n: number) => { const d = new Date(k + "T12:00:00"); d.setDate(d.getDate() + n); return ymd(d) }
const DN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
export const dayLabel = (k: string) => { const t = todayKey(); if (k === t) return "Today"; if (k === addDays(t, 1)) return "Tomorrow"; const d = new Date(k + "T12:00:00"); return `${DN[d.getDay()]} ${d.getDate()}` }
export const shortDate = (k: string) => { const d = new Date(k + "T12:00:00"); return `${MN[d.getMonth()]} ${d.getDate()}` }
export const headDate = () => { const d = new Date(); return `${DN[d.getDay()]}, ${MN[d.getMonth()]} ${d.getDate()}` }

// ---------- state kept between taps ----------
export type UI = { tab: "today" | "next" | "all"; page: Record<string, number>; calSel: string | null; calMonth: number; wkSel: string | null; day?: string }
// A picked day / month / page lasts until midnight; a new day starts back on today.
export const getUI = (): UI => {
  const u = Storage.get<UI>("ui"), d = { tab: "today", page: {}, calSel: null, calMonth: 0, wkSel: null } as UI
  return !u ? d : u.day === todayKey() ? u : { ...d, tab: u.tab }
}
export const setUI = (p: Partial<UI>) => Storage.set("ui", { ...getUI(), ...p, day: todayKey() })
// Optimistic ticks: shown at once, kept until Notion agrees (max 15 min)
type Ov = Record<string, { done: boolean; at: number }>
export const getOv = (): Ov => Storage.get<Ov>("ov") ?? {}
export const setOv = (o: Ov) => Storage.set("ov", o)

// ---------- Notion ----------
export const token = () => Keychain.get("notion_token")
async function notion(path: string, method: string, body?: any) {
  const t = token(); if (!t) throw new Error("No Notion token. Open the LifeWidgets script once to set it up.")
  const r = await fetch("https://api.notion.com/v1/" + path, { method, headers: { "Authorization": "Bearer " + t, "Notion-Version": NV, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
  if (!r.ok) throw new Error(`Notion ${r.status}: ${(await r.text()).slice(0, 160)}`)
  return r.json()
}
const prop = (p: any, k: string) => p?.properties?.[k]
function toTask(p: any): Task {
  const due: string | null = prop(p, "Due")?.date?.start ?? null
  const at = due && due.length > 10 ? new Date(due) : null // timed: show in phone's local time
  return { id: p.id, n: (prop(p, "Task name")?.title ?? []).map((x: any) => x.plain_text).join("") || "Untitled", due: at ? ymd(at) : due, tm: at ? `${pad(at.getHours())}:${pad(at.getMinutes())}` : null, tp: prop(p, "Topic")?.select?.name ?? "Other", myDay: !!prop(p, "My Day")?.checkbox }
}
// Taps re-draw from cache (instant); Notion is re-read at most every 5 min.
const FRESH = 5 * 60e3
export const clearCache = () => { Storage.remove("tasksAt"); Storage.remove("evc") }
export async function loadTasks(force = false): Promise<{ tasks: Task[]; stale: boolean; err?: string }> {
  const at = Storage.get<number>("tasksAt"), cached = Storage.get<Task[]>("tasks")
  if (!force && cached && at && Date.now() - at < FRESH) return { tasks: cached, stale: false }
  try {
    const horizon = addDays(todayKey(), 30), out: Task[] = []; let cursor: string | undefined
    do {
      const res: any = await notion(`data_sources/${TASKS_DS}/query`, "POST", {
        page_size: 100, start_cursor: cursor,
        filter: { and: [{ property: "Done", checkbox: { equals: false } }, { or: [{ property: "Type", select: { is_empty: true } }, { property: "Type", select: { does_not_equal: "Event" } }] },
          
          { or: [{ property: "Due", date: { on_or_before: horizon } }, { property: "My Day", checkbox: { equals: true } }] }] },
        sorts: [{ property: "Due", direction: "ascending" }]
      })
      out.push(...res.results.map(toTask)); cursor = res.has_more ? res.next_cursor : undefined
    } while (cursor && out.length < 300)
    Storage.set("tasks", out); Storage.set("tasksAt", Date.now()); Storage.remove("taskErr"); return { tasks: out, stale: false }
  } catch (e: any) { const err = String(e?.message ?? e); Storage.set("taskErr", err); return { tasks: Storage.get<Task[]>("tasks") ?? [], stale: true, err } }
}
export async function setDone(id: string, done: boolean) {
  await notion(`pages/${id}`, "PATCH", { properties: { "Done": { checkbox: done }, "Status": { status: { name: done ? "Done" : "Not started" } } } })
}
export async function createTask(name: string, due: string, topic: string) {
  return notion("pages", "POST", { parent: { type: "data_source_id", data_source_id: TASKS_DS }, properties: { "Task name": { title: [{ text: { content: name } }] }, "Due": { date: { start: due } }, "Topic": { select: { name: topic } }, "Type": { select: { name: "Task" } } } })
}
export async function testToken(t: string) {
  const r = await fetch(`https://api.notion.com/v1/data_sources/${TASKS_DS}`, { headers: { "Authorization": "Bearer " + t, "Notion-Version": NV } })
  return r.ok ? "ok" : `Notion said ${r.status}. Check the token and that the Tasks database is shared with the integration.`
}

// ---------- typed text: "call landlord מחר #home" ----------
const WD: Record<string, number> = { sunday: 0, ראשון: 0, monday: 1, שני: 1, tuesday: 2, שלישי: 2, wednesday: 3, רביעי: 3, thursday: 4, חמישי: 4, friday: 5, שישי: 5, saturday: 6, שבת: 6 }
// base = the day picked in the calendar widget; date words (מחר, Sunday…) still count from today
export function parseTask(text: string, base?: string) {
  let t = " " + text.trim() + " ", due = todayKey(), topic = "Other"; const t0 = t
  const tag = t.match(/#(\S+)/); if (tag) { const f = TAGS.find(([re]) => re.test(tag[1])); if (f) topic = f[1]; t = t.replace(tag[0], " ") }
  if (/\s(מחרתיים|day after tomorrow)\s/i.test(t)) { due = addDays(due, 2); t = t.replace(/\s(מחרתיים|day after tomorrow)\s/i, " ") }
  else if (/\s(מחר|tomorrow)\s/i.test(t)) { due = addDays(due, 1); t = t.replace(/\s(מחר|tomorrow)\s/i, " ") }
  else if (/\s(היום|today)\s/i.test(t)) t = t.replace(/\s(היום|today)\s/i, " ")
  else if (/\s(שבוע הבא|next week)\s/i.test(t)) { due = addDays(due, 7); t = t.replace(/\s(שבוע הבא|next week)\s/i, " ") }
  else for (const k in WD) { const re = new RegExp(`\\s(on |next |ב?יום |ב)?${k}\\s`, "i"); if (re.test(t)) { const now = new Date().getDay(); due = addDays(due, ((WD[k] - now + 7) % 7) || 7); t = t.replace(re, " "); break } }
  const said = t.replace(/\s+/g, " ") !== t0.replace(/#\S+/, " ").replace(/\s+/g, " ")
  if (!said && base) due = base
  return { name: t.replace(/\s+/g, " ").trim(), due, topic }
}

// ---------- iPhone Calendar: events + holidays only ----------
export async function loadEvents(from: string, days: number): Promise<Ev[]> {
  const key = from + "|" + days, evc = Storage.get<Record<string, { at: number; list: Ev[] }>>("evc") ?? {}
  if (evc[key] && Date.now() - evc[key].at < FRESH) return evc[key].list
  try {
    const s = new Date(from + "T00:00:00"), e = new Date(addDays(from, days) + "T00:00:00")
    const list = await CalendarEvent.getAll(s, e)
    const out: Ev[] = []
    for (const x of list) {
      const hol = HOLCAL.test(x.calendar?.title ?? ""), big = BIG.test(x.title ?? "")
      const d = new Date(x.startDate), k = ymd(d)
      out.push({ day: k, title: x.title, tm: x.isAllDay ? "" : `${pad(d.getHours())}:${pad(d.getMinutes())}`, hol, ic: hol ? "✦" : (ICON.find(([re]) => re.test(x.title))?.[1] ?? (big ? "★" : "●")) })
    }
    const seen = new Set<string>(); const uniq = out.filter(e => { const k = e.day + "|" + e.title.trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true })
    out.length = 0; out.push(...uniq)
    out.sort((a, b) => (a.day + a.tm).localeCompare(b.day + b.tm))
    Storage.set("events", out)
    for (const k in evc) if (Date.now() - evc[k].at >= FRESH) delete evc[k]
    evc[key] = { at: Date.now(), list: out }; Storage.set("evc", evc); return out
  } catch (e) { return Storage.get<Ev[]>("events") ?? [] }
}
