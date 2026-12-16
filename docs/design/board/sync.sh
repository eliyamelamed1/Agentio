#!/bin/bash
# Reads the GitHub issues and prints the board data JSON {items, updatedAt}.
# Claude writes it to the board page's db doc "board/data" (db_write), and applies pending moves (db collection "cards").
gh api "repos/eliyamelamed1/agentio/issues?state=all&per_page=100" --jq '[.[]|select(.pull_request|not)|{n:.number,t:.title,s:.state,b:(.body//""),l:[.labels[].name]}]' | python3 -c '
import json,sys,time
cols=["Backlog","Todo","Task enrichment","Approved (task)","In progress","Approved (Result)","Staging","Production"]
d=json.load(sys.stdin);items=[]
for i in d:
    c=None
    for k in reversed(cols):
        if k in i["l"]: c=k;break
    if not c and any(l.startswith("Task enrichment") for l in i["l"]): c="Task enrichment"
    if not c or (i["s"]=="closed" and c!="Approved (Result)"): continue
    ty=next((l[6:] for l in i["l"] if l.startswith("type: ")),None)
    tags=[l for l in i["l"] if l not in cols and not l.startswith("Task enrichment") and not l.startswith("type: ")]
    import re
    body=re.sub(r"\n?\s*(🤖 Generated with.*|https://claude.ai/code/\S+)\s*$","",i["b"].replace("\r","")).strip()
    items.append({"n":i["n"],"t":i["t"],"c":c,"type":ty,"tags":tags,"d":body[:500]+("…" if len(body)>500 else "")})
done=sorted([x for x in items if x["c"]=="Approved (Result)"],key=lambda x:-x["n"])[:6]
keep={x["n"] for x in done}
items=[x for x in items if x["c"]!="Approved (Result)" or x["n"] in keep]
import os
wait={int(k):v for k,v in (p.split("=",1) for p in os.environ.get("WAIT","").split(",") if "=" in p)}
for x in items:
    if x["n"] in wait: x["wait"]=wait[x["n"]]
print(json.dumps({"items":items,"updatedAt":int(time.time()*1000)}))'
