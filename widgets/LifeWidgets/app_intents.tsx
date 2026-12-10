// Widget taps run here, in the background. The app never opens.
import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { getOv, setOv, setDone, getUI, setUI } from "./lib"

export const ToggleTask = AppIntentManager.register({
  name: "ToggleTask", protocol: AppIntentProtocol.AppIntent,
  perform: async ({ id, done, t }: { id: string; done: boolean; t?: any }) => {
    const ov = getOv(); (ov as any)[id] = { done, at: Date.now(), t }; setOv(ov)   // show the tick right away
    Widget.reloadAll()
    try { await setDone(id, done) } catch (e) { const o = getOv(); delete o[id]; setOv(o) } // undo on failure
    Widget.reloadAll()
  }
})
export const SetTab = AppIntentManager.register({
  name: "SetTab", protocol: AppIntentProtocol.AppIntent,
  perform: async (tab: "today" | "next" | "all") => { setUI({ tab, page: {} }); Widget.reloadAll() }
})
export const Page = AppIntentManager.register({
  name: "Page", protocol: AppIntentProtocol.AppIntent,
  perform: async ({ key, to }: { key: string; to: number }) => { const ui = getUI(); setUI({ page: { ...ui.page, [key]: Math.max(0, to) } }); Widget.reloadAll() }
})
export const CalDay = AppIntentManager.register({
  name: "CalDay", protocol: AppIntentProtocol.AppIntent,
  perform: async ({ which, day }: { which: "month" | "week"; day: string }) => { // tap the picked day again = back to today
    const ui = getUI(), cur = which === "month" ? ui.calSel : ui.wkSel, v = cur === day ? null : day
    setUI(which === "month" ? { calSel: v } : { wkSel: v }); Widget.reloadAll() }
})
export const CalMonth = AppIntentManager.register({
  name: "CalMonth", protocol: AppIntentProtocol.AppIntent,
  perform: async (delta: number) => { const ui = getUI(); setUI({ calMonth: ui.calMonth + delta, calSel: null }); Widget.reloadAll() }
})
