// Opens from the widget's "＋ Add a task…" (keyboard up), or by itself for setup.
import { Navigation, NavigationStack, Script, Widget, VStack, HStack, Text, TextField, SecureField, Button, Spacer, List, Section, useState } from "scripting"
import { parseTask, createTask, dayLabel, TOPICS, Task, token, testToken, loadTasks, clearCache } from "./lib"

function AddTask() {
  const dismiss = Navigation.useDismiss()
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("")
  const p = parseTask(text, Script.queryParameters?.day || undefined)
  const save = async () => {
    if (!p.name || busy) return
    setBusy(true); setErr("")
    try {
      const res: any = await createTask(p.name, p.due, p.topic)
      const cached = Storage.get<Task[]>("tasks") ?? []
      Storage.set("tasks", [...cached, { id: res.id, n: p.name, due: p.due, tm: null, tp: p.topic, myDay: false }])
      Widget.reloadAll(); dismiss()
    } catch (e: any) { setErr(String(e?.message ?? e)); setBusy(false) }
  }
  return <NavigationStack>
    <VStack alignment="leading" spacing={10} padding navigationTitle="New task" navigationBarTitleDisplayMode="inline"
      toolbar={{ cancellationAction: <Button title="Cancel" action={dismiss} />, confirmationAction: <Button title={busy ? "Adding…" : "Add"} action={save} disabled={!p.name || busy} /> }}>
      <TextField title="Task" value={text} onChanged={setText} prompt="Add a task…  (מחר / tomorrow / #job)" autofocus onSubmit={save} />
      {text ? <Text font="caption" foregroundStyle="secondaryLabel">{dayLabel(p.due)} · {TOPICS[p.topic] ?? "•"} {p.topic}</Text> : null}
      {err ? <Text font="caption" foregroundStyle="systemRed">{err}</Text> : null}
      <Spacer />
    </VStack>
  </NavigationStack>
}

function Setup() {
  const dismiss = Navigation.useDismiss()
  const [tok, setTok] = useState(token() ?? ""), [msg, setMsg] = useState(token() ? "Token saved ✓" : "")
  const saveTok = async () => {
    setMsg("Checking…"); const r = await testToken(tok.trim())
    if (r === "ok") { Keychain.set("notion_token", tok.trim()); clearCache(); Widget.reloadAll(); setMsg("Connected to Notion ✓") } else setMsg(r)
  }
  const prev = (family: any, param: string) => Widget.preview({ family, parameters: { options: { Tasks: "tasks", Calendar: "calendar" }, default: param } })
  return <NavigationStack>
    <List navigationTitle="Life Widgets" toolbar={{ cancellationAction: <Button title="Close" action={dismiss} /> }}>
      <Section header={<Text>1 · Notion</Text>} footer={<Text>Paste an internal integration token. In Notion, share the Tasks database with that integration.</Text>}>
        <SecureField title="Token" value={tok} onChanged={setTok} prompt="ntn_…" />
        <Button title="Save and test" action={saveTok} />
        <Button title="Check tasks load" action={async () => { setMsg("Loading…"); const r = await loadTasks(true); setMsg(r.err ? "✗ " + r.err : `✓ ${r.tasks.length} tasks loaded` + (r.tasks[0] ? ` (first: ${r.tasks[0].n}, ${r.tasks[0].due ?? "no date"})` : "")); Widget.reloadAll() }} />
        {msg ? <Text font="caption">{msg}</Text> : null}
      </Section>
      <Section header={<Text>2 · Calendar</Text>} footer={<Text>Events come from your iPhone Calendar (your Google calendar synced there). Holidays come from a holiday calendar, e.g. "Jewish Holidays" or "Israel Holidays".</Text>}>
        <Button title="Allow calendar access" action={async () => { try { await CalendarEvent.getAll(new Date(), new Date(Date.now() + 864e5)); setMsg("Calendar access ✓") } catch (e: any) { setMsg(String(e)) } }} />
      </Section>
      <Section header={<Text>3 · Preview</Text>}>
        <Button title="Tasks · medium" action={() => prev("systemMedium", "Tasks")} />
        <Button title="Tasks · large" action={() => prev("systemLarge", "Tasks")} />
        <Button title="Calendar · large" action={() => prev("systemLarge", "Calendar")} />
      </Section>
    </List>
  </NavigationStack>
}

async function run() {
  const add = Script.queryParameters?.add
  await Navigation.present({ element: add ? <AddTask /> : <Setup /> })
  Script.exit()
}
run()
