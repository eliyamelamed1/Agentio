// Home-screen widget. Parameter "calendar" = Calendar widget, anything else = Tasks widget.
import { Widget, Script, VStack, HStack, Text, Spacer, Button, Link, Image, Circle, RoundedRectangle } from "scripting"
import { C, TOPICS, Task, Ev, loadTasks, loadEvents, getUI, getOv, setOv, todayKey, addDays, dayLabel, shortDate, headDate, ymd } from "./lib"
import { ToggleTask, SetTab, Page, CalDay, CalMonth } from "./app_intents"

const fam = Widget.family, small = fam === "systemSmall", large = !small && fam !== "systemMedium" // large, extra-large, any tall size
const isCal = (Widget.parameter ?? "").toLowerCase().includes("cal")
const T = todayKey()
const W = (Widget.displaySize?.width ?? 338) - 22, H = (Widget.displaySize?.height ?? 354) - 22
const pill = (bg: string) => ({ background: bg, clipShape: { type: "rect", cornerRadius: 6 } as any })

function Header({ title, right }: { title: string; right?: any }) {
  return <HStack spacing={6} frame={{ height: 20 }}>
    <Text font={14.5} fontWeight="bold" foregroundStyle={C.text} lineLimit={1}>{title}</Text>
    {small ? null : <Text font={11} foregroundStyle={C.dim} lineLimit={1}>{headDate()}</Text>}
    <Spacer />
    {right}
  </HStack>
}

// ---------------- TASKS ----------------
type Row = Task & { done: boolean }
function TaskRow({ t }: { t: Row }) {
  const late = !!t.due && t.due < T
  const meta = t.tm ?? (late ? shortDate(t.due!) : t.due && t.due > T ? dayLabel(t.due) : "")
  return <Button buttonStyle="plain" intent={ToggleTask({ id: t.id, done: !t.done, t })}>
    <HStack spacing={7} padding={{ horizontal: 6 }} frame={{ height: 21, maxWidth: "infinity" }} {...pill(C.row)}>
      <Image systemName={t.done ? "checkmark.square.fill" : "square"} font={12} foregroundStyle={t.done ? C.today : late ? C.over : C.dim} />
      <Text font={12} lineLimit={1} foregroundStyle={t.done ? C.dim : C.text} strikethrough={t.done ? C.dim : undefined}>{t.n}</Text>
      <Spacer />
      {meta ? <Text font={10} foregroundStyle={late ? C.over : C.dim}>{meta}</Text> : null}
      {small ? null : <Text font={10} foregroundStyle={C.dim}>{TOPICS[t.tp] ?? "•"}</Text>}
    </HStack>
  </Button>
}
function GroupHead({ label, n, color, ic }: { label: string; n: number; color: string; ic: string }) {
  return <HStack spacing={5} frame={{ height: 14 }}>
    <Text font={10.5} foregroundStyle={color}>{ic}</Text>
    <Text font={10.5} fontWeight="semibold" foregroundStyle="#b5b5b5">{label}</Text>
    <Text font={9} fontWeight="bold" foregroundStyle={color} padding={{ horizontal: 5 }} background={({ [C.over]: "#4a2e2c", [C.task]: "#2b3646" } as any)[color] ?? "#363636"} clipShape={{ type: "rect", cornerRadius: 7 }}>{String(n)}</Text>
    <Spacer />
  </HStack>
}
const addURL = (day?: string) => Script.createRunURLScheme(Script.name, day && day !== T ? { add: "1", day } : { add: "1" })
function AddBar({ page, pages, pkey }: { page: number; pages: number; pkey: string }) {
  return <HStack spacing={5} frame={{ height: 28 }}>
    <Link url={addURL()}>
      <HStack padding={{ horizontal: 9 }} frame={{ height: 28, maxWidth: "infinity" }} background="#1a1a1a" clipShape={{ type: "rect", cornerRadius: 8 }}>
        <Text font={12} foregroundStyle={C.dim}>＋ Add a task…</Text><Spacer />
      </HStack>
    </Link>
    {pages > 1 ? <Button buttonStyle="plain" intent={Page({ key: pkey, to: page - 1 })}><Text font={13} foregroundStyle={page > 0 ? "#cfcfcf" : "#444"} frame={{ width: 26, height: 26 }} {...pill("#2c2c2c")}>‹</Text></Button> : null}
    {pages > 1 ? <Button buttonStyle="plain" intent={Page({ key: pkey, to: page + 1 >= pages ? page : page + 1 })}><Text font={13} foregroundStyle={page + 1 < pages ? "#cfcfcf" : "#444"} frame={{ width: 26, height: 26 }} {...pill("#2c2c2c")}>›</Text></Button> : null}
  </HStack>
}
function Tabs({ tab }: { tab: string }) {
  return <HStack spacing={2} padding={2} background="#1a1a1a" clipShape={{ type: "rect", cornerRadius: 7 }}>
    {([["today", "Today"], ["next", "Next"], ["all", "All"]] as const).map(([k, l]) =>
      <Button buttonStyle="plain" intent={SetTab(k)}><Text font={10} padding={{ horizontal: 7 }} frame={{ height: 18 }} foregroundStyle={tab === k ? C.text : C.dim} background={tab === k ? "#2f2f2f" : "#1a1a1a"} clipShape={{ type: "rect", cornerRadius: 5 }}>{l}</Text></Button>)}
  </HStack>
}
async function taskRows() {
  const { tasks, stale, err } = await loadTasks()
  // merge optimistic ticks
  const ov = getOv(), now = Date.now(); let changed = false
  const rows: Row[] = tasks.map(t => ({ ...t, done: false }))
  for (const id in ov) {
    const o = ov[id] as any, inList = rows.find(r => r.id === id)
    if (now - o.at > 15 * 60e3 || (!o.done && inList)) { delete ov[id]; changed = true; continue }
    if (inList) inList.done = o.done; else if (o.done && o.t) rows.push({ ...o.t, done: true })
  }
  if (changed) setOv(ov)
  rows.sort((a, b) => (a.due ?? T).localeCompare(b.due ?? T) || (a.tm ?? "99").localeCompare(b.tm ?? "99"))
  return { rows, stale, err }
}
async function TasksWidget() {
  const { rows, stale } = await taskRows()
  const ui = getUI(), tab = small ? "today" : ui.tab
  const L = rows.filter(t => tab === "all" ? true : tab === "next" ? !!t.due && t.due > T : (!t.due || t.due <= T || t.myDay))
  const left = rows.filter(t => !t.done && (!t.due || t.due <= T)).length, late = rows.filter(t => !t.done && t.due && t.due < T).length
  if (small) {
    return <VStack alignment="leading" spacing={3} padding={11}>
      <Header title="☐ Tasks" right={late ? <Text font={10.5} foregroundStyle={C.over}>● {late} late</Text> : null} />
      <HStack alignment="lastTextBaseline" spacing={4}><Text font={28} fontWeight="bold" foregroundStyle={C.text}>{String(left)}</Text><Text font={11} foregroundStyle={C.dim}>left today</Text></HStack>
      {L.slice(0, 2).map(t => <TaskRow t={t} />)}
      <Spacer />
      <Link url={addURL()}><Text font={11} foregroundStyle={C.dim} padding={{ horizontal: 8 }} frame={{ height: 22, maxWidth: "infinity", alignment: "leading" }} background="#1a1a1a" clipShape={{ type: "rect", cornerRadius: 7 }}>＋ Add</Text></Link>
    </VStack>
  }
  const per = large ? Math.max(6, Math.floor((H - 20 - 30 - 3 * 16) / 23)) : 3, key = fam + tab, pages = Math.max(1, Math.ceil(L.length / per)), page = Math.min(ui.page[key] ?? 0, pages - 1)
  const sl = L.slice(page * per, page * per + per)
  const body: any[] = []; let last = ""
  for (const t of sl) {
    const g = t.due && t.due < T ? "Overdue" : (!t.due || t.due <= T) ? "Today" : "Upcoming"
    if (large && g !== last) {
      const col = g === "Overdue" ? C.over : g === "Today" ? C.task : C.dim
      body.push(<GroupHead label={g} color={col} ic={g === "Overdue" ? "!" : g === "Today" ? "☐" : "›"} n={L.filter(x => !x.done && (x.due && x.due < T ? "Overdue" : (!x.due || x.due <= T) ? "Today" : "Upcoming") === g).length} />); last = g
    }
    body.push(<TaskRow t={t} />)
  }
  if (stale) body.unshift(<ErrLine err={err} />)
  if (!sl.length) body.push(<Text font={12} foregroundStyle={C.dim} padding={{ top: 8 }}>{stale ? "Can't reach Notion right now" : "Nothing here ✓"}</Text>)
  return <VStack alignment="leading" spacing={2} padding={11}>
    <Header title="☐ Tasks" right={<HStack spacing={6}><Text font={11} fontWeight="semibold" foregroundStyle={stale ? C.over : C.left}>{stale ? "offline" : `${left} left`}</Text><Tabs tab={tab} /></HStack>} />
    {body}
    <Spacer />
    <AddBar page={page} pages={pages} pkey={key} />
  </VStack>
}

const ErrLine = ({ err }: { err?: string }) => err ? <Text font={10} lineLimit={2} foregroundStyle={C.over}>⚠ Tasks: {err.includes("No Notion token") ? "no Notion token. Open LifeWidgets → Save and test" : err}</Text> : null

// ---------------- CALENDAR (month/week + selected day's items) ----------------
function EvRow({ e, meta }: { e: Ev; meta?: string }) {
  return <HStack spacing={7} padding={{ horizontal: 6 }} frame={{ height: 21, maxWidth: "infinity" }} {...pill(C.row)}>
    <Text font={11} foregroundStyle={e.hol ? C.holDot : C.ev}>{e.ic}</Text>
    <Text font={12} lineLimit={1} foregroundStyle={e.hol ? C.hol : C.evT} italic={e.hol}>{e.title}</Text>
    <Spacer /><Text font={10} foregroundStyle={C.dim}>{meta ?? e.tm}</Text>
  </HStack>
}
// Calendar add bar: adds to the picked day (today if none)
function CalAdd({ sel }: { sel: string }) {
  const lbl = sel === T ? "＋ Add a task…" : `＋ Add to ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(sel + "T12:00:00").getDay()]}, ${shortDate(sel)}…`
  return <Link url={addURL(sel)}>
    <HStack padding={{ horizontal: 9 }} frame={{ height: 28, maxWidth: "infinity" }} background="#1a1a1a" clipShape={{ type: "rect", cornerRadius: 8 }}>
      <Text font={12} foregroundStyle={C.dim}>{lbl}</Text><Spacer /><Text font={10} foregroundStyle="#5d5d5d">{sel === T ? "Today" : shortDate(sel)}</Text>
    </HStack>
  </Link>
}
// Only the selected day: holidays, events, overdue (today only), tasks
function dayList(evs: Ev[], rows: Row[], sel: string, n: number, heads: boolean) {
  const hol = evs.filter(e => e.day === sel && e.hol), ev = evs.filter(e => e.day === sel && !e.hol)
  const over = sel === T ? rows.filter(t => t.due && t.due < T) : []
  const tk = rows.filter(t => sel === T ? (!t.due || t.due === T || (t.myDay && !(t.due && t.due < T))) : t.due === sel)
  const groups: [string, string, string, any[]][] = [
    ["Holiday", C.holDot, "✦", hol.map(e => <EvRow e={e} />)],
    ["Events", C.ev, "●", ev.map(e => <EvRow e={e} />)],
    ["Overdue", C.over, "!", over.map(t => <TaskRow t={t} />)],
    ["Tasks", C.task, "☐", tk.map(t => <TaskRow t={t} />)]]
  const out: any[] = []; let used = 0
  for (const [label, color, ic, items] of groups) {
    if (!items.length || used >= n) continue
    const room = n - used - (heads ? 1 : 0); if (room <= 0) break
    if (heads) out.push(<GroupHead label={label} color={color} ic={ic} n={items.length} />)
    out.push(...items.slice(0, room)); used += (heads ? 1 : 0) + Math.min(room, items.length)
  }
  return out
}
// Month cell (look A): date left + task count right, up to 2 event names; holiday = gold date only
function MonthCell({ k, evs, rows, sel, h, w }: { k: string; evs: Ev[]; rows: Row[]; sel: string; h: number; w: number }) {
  const d = new Date(k + "T12:00:00"), ev = evs.filter(e => e.day === k && !e.hol), hol = evs.some(e => e.day === k && e.hol)
  const n = rows.filter(t => !t.done && t.due === k).length, late = k < T, isT = k === T, isS = k === sel && !isT
  const fit = Math.max(0, Math.min(2, Math.floor((h - 15) / 12))), shown = ev.slice(0, fit), more = ev.length - shown.length
  return <Button buttonStyle="plain" intent={CalDay({ which: "month", day: k })} frame={{ width: w, height: h }}>
    <VStack alignment="leading" spacing={1} padding={{ leading: 2, trailing: 2, top: 2 }} frame={{ width: w, height: h, alignment: "top" }} background={isS ? "#2a2a2a" : C.bg} clipShape={{ type: "rect", cornerRadius: 6 }}
      overlay={isT ? <RoundedRectangle cornerRadius={6} stroke={{ shapeStyle: "#2d5d96", strokeStyle: { lineWidth: 1 } }} /> : undefined}>
      <HStack spacing={0} frame={{ height: 13 }}>
        <Text font={10.5} fontWeight={isT ? "bold" : "regular"} foregroundStyle={hol ? C.hol : isT ? "#ffffff" : late ? "#6f6f6f" : "#d4d4d4"}>{String(d.getDate())}</Text>
        <Spacer />
        {n ? <Text font={8} fontWeight="bold" foregroundStyle={late ? C.over : C.task} padding={{ horizontal: 3 }} background={late ? "#4a2e2c" : "#2b3646"} clipShape={{ type: "rect", cornerRadius: 5 }}>{String(n)}</Text> : null}
      </HStack>
      {shown.map(e => <HStack spacing={2} padding={{ trailing: 2 }} frame={{ height: 11, maxWidth: "infinity", alignment: "leading" }} background="#2f2b4a" clipShape={{ type: "rect", cornerRadius: 3 }}>
        <RoundedRectangle cornerRadius={1} fill={C.ev} frame={{ width: 2, height: 7 }} />
        <Text font={7.5} lineLimit={1} foregroundStyle={C.evT}>{e.title}</Text>
      </HStack>)}
      {more > 0 ? (fit ? <Text font={7} foregroundStyle={C.dim}>+{more}</Text> : <Circle fill={C.ev} frame={{ width: 4, height: 4 }} />) : null}
    </VStack>
  </Button>
}
function Cell({ k, evs, rows, sel, which, h, w }: { k: string; evs: Ev[]; rows: Row[]; sel: string; which: "month" | "week"; h: number; w: number }) {
  const d = new Date(k + "T12:00:00"), hasEv = evs.some(e => e.day === k && !e.hol), hol = evs.some(e => e.day === k && e.hol)
  const tks = rows.filter(t => !t.done && t.due === k), tkCol = k < T ? C.over : C.task
  const isT = k === T, isS = k === sel && !isT
  return <Button buttonStyle="plain" intent={CalDay({ which, day: k })} frame={{ width: w, height: h }}>
    <VStack spacing={2} frame={{ width: w, height: h }} background={isS ? "#2a2a2a" : C.bg} clipShape={{ type: "rect", cornerRadius: 6 }}
      overlay={isT ? <RoundedRectangle cornerRadius={6} stroke={{ shapeStyle: "#2d5d96", strokeStyle: { lineWidth: 1 } }} /> : undefined}>
      {which === "week" ? <Text font={8.5} foregroundStyle={C.dim}>{["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][d.getDay()]}</Text> : null}
      <Text font={10.5} fontWeight={isT ? "bold" : "regular"} foregroundStyle={hol ? C.hol : isT ? "#ffffff" : k < T ? "#6f6f6f" : "#d4d4d4"}>{String(d.getDate())}</Text>
      <HStack spacing={2} frame={{ height: 4 }}>
        {hasEv ? <Circle fill={C.ev} frame={{ width: 4, height: 4 }} /> : null}
        {tks.length ? <Circle fill={tkCol} frame={{ width: 4, height: 4 }} /> : null}
        {which === "week" && hol && !hasEv && !tks.length ? <Circle fill={C.holDot} frame={{ width: 4, height: 4 }} /> : null}
      </HStack>
    </VStack>
  </Button>
}
async function CalendarWidget() {
  const ui = getUI()
  if (small) {
    const evs = await loadEvents(T, 120), nx = evs.find(e => !e.hol && e.day >= T), hol = evs.find(e => e.hol && e.day === T)
    const days = nx ? Math.round((new Date(nx.day + "T12:00:00").getTime() - new Date(T + "T12:00:00").getTime()) / 864e5) : 0
    return <VStack alignment="leading" spacing={3} padding={11}>
      <Header title="📅 Next" />
      {nx ? <HStack alignment="lastTextBaseline" spacing={4}><Text font={28} fontWeight="bold" foregroundStyle={C.text}>{days === 0 ? "Today" : String(days)}</Text>{days ? <Text font={11} foregroundStyle={C.dim}>days</Text> : null}</HStack> : <Text font={12} foregroundStyle={C.dim}>No events ahead</Text>}
      {nx ? <Text font={12} lineLimit={2} foregroundStyle={C.evT}>{nx.ic} {nx.title}</Text> : null}
      {nx ? <Text font={10.5} foregroundStyle={C.dim}>{dayLabel(nx.day)}{nx.tm ? " · " + nx.tm : ""}</Text> : null}
      <Spacer />
      {hol ? <Text font={10.5} lineLimit={1} foregroundStyle={C.hol}>✦ {hol.title}</Text> : null}
    </VStack>
  }
  if (!large) { // medium: this week + selected day
    const sun = addDays(T, -new Date().getDay()), week = Array.from({ length: 7 }, (_, i) => addDays(sun, i))
    const evs = await loadEvents(sun, 60), { rows, err } = await taskRows(), sel = ui.wkSel && week.includes(ui.wkSel) ? ui.wkSel : T
    const list = dayList(evs, rows, sel, 1, false)
    return <VStack alignment="leading" spacing={4} padding={11}>
      <Header title="📅 This week" />
      <HStack spacing={3}>{week.map(k => <Cell k={k} evs={evs} rows={rows} sel={sel} which="week" h={34} w={Math.floor((W - 18) / 7)} />)}</HStack>
      {list.length ? list : <Text font={11} foregroundStyle={C.dim} padding={{ leading: 6 }}>Nothing this day ✓</Text>}
      <ErrLine err={err} />
      <Spacer />
      <CalAdd sel={sel} />
    </VStack>
  }
  // large: month
  const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + ui.calMonth)
  const first = ymd(base), dim = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  const evs = await loadEvents(first, Math.max(dim, 45)), { rows, err } = await taskRows()
  const sel = ui.calSel ?? (ui.calMonth === 0 ? T : first)
  const cells: (string | null)[] = [...Array(base.getDay()).fill(null), ...Array.from({ length: dim }, (_, i) => addDays(first, i))]
  while (cells.length % 7) cells.push(null)
  const grid: (string | null)[][] = []; for (let i = 0; i < cells.length; i += 7) grid.push(cells.slice(i, i + 7))
  const title = base.toLocaleDateString("en-US", { month: "long", year: "numeric" })
  const ch = Math.max(26, Math.min(54, Math.floor((H * 0.56 - 35) / grid.length)))
  const list = dayList(evs, rows, sel, Math.max(3, Math.floor((H - 22 - 15 - grid.length * (ch + 2) - 26 - 32) / 21)), true)
  const navBtn = (d: number, s: string) => <Button buttonStyle="plain" intent={CalMonth(d)}><Text font={13} foregroundStyle="#cfcfcf" frame={{ width: 24, height: 20 }} {...pill("#2c2c2c")}>{s}</Text></Button>
  return <VStack alignment="leading" spacing={2} padding={11}>
    <HStack spacing={5} frame={{ height: 20 }}>
      <Text font={14.5} fontWeight="bold" foregroundStyle={C.text}>{title}</Text><Spacer />
      {navBtn(-1, "‹")}{navBtn(1, "›")}
    </HStack>
    <HStack spacing={0}>{["S", "M", "T", "W", "T", "F", "S"].map(x => <Text font={9} foregroundStyle="#7f7f7f" frame={{ width: Math.floor(W / 7) }}>{x}</Text>)}</HStack>
    {grid.map(r => <HStack spacing={0}>{r.map(k => k ? <MonthCell k={k} evs={evs} rows={rows} sel={sel} h={ch} w={Math.floor(W / 7)} /> : <Spacer frame={{ width: Math.floor(W / 7), height: 1 }} />)}</HStack>)}
    <RoundedRectangle fill="#2c2c2c" frame={{ height: 1 }} padding={{ vertical: 3 }} />
    <Text font={10.5} fontWeight="semibold" foregroundStyle="#b5b5b5">{sel === T ? "Today, " + shortDate(T) : (sel === addDays(T, 1) ? "Tomorrow, " : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(sel + "T12:00:00").getDay()] + ", ") + shortDate(sel)}</Text>
    {list.length ? list : <Text font={11} foregroundStyle={C.dim} padding={{ leading: 6 }}>Nothing this day ✓</Text>}
    <ErrLine err={err} />
    <Spacer />
    <CalAdd sel={sel} />
  </VStack>
}

async function main() {
  const view = isCal ? await CalendarWidget() : await TasksWidget()
  Widget.present(<VStack widgetBackground={{ light: C.bg, dark: C.bg }}>{view}</VStack>, { reloadPolicy: { policy: "after", date: new Date(Math.min(Date.now() + 15 * 60e3, new Date(addDays(T, 1) + "T00:00:30").getTime())) } })
}
main()
