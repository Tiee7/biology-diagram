#!/usr/bin/env node
// Offline prompt compiler. No network calls or file writes.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

function compile(card, readTemplate) {
  function check(ok, message) { if (!ok) throw new Error(message); }
  const valid = s => typeof s === "string" && s.trim() && !/[\r\n{}]/u.test(s);
  const {rarity = "N"} = card;
  check(["N", "R", "SR", "SSR"].includes(rarity), "稀有度须为 N、R、SR 或 SSR");
  const fields = ["id","series","title","english","subject","habitat","fact","whole","detail","caption","question"];
  for (const key of fields) check(valid(card[key]), "缺失或无效字段 " + key);
  const id = /^(\d{1,3})-([1-9]\d?)$/.exec(card.id);
  check(id && Number(id[1]) > 0, "图号格式示例 14-1");
  const number = "No. " + id[1].padStart(3,"0") + "-" + id[2];
  for (const [key,min,max] of [["labels",2,6],["examples",3,3]]) {
    const rows = card[key];
    check(Array.isArray(rows) && rows.length >= min && rows.length <= max, key + " 数量有误");
    check(rows.every(r => Array.isArray(r) && r.length === 2 && r.every(valid)), key + " 需要名称与画面说明");
    check(new Set(rows.map(r=>r[0])).size === rows.length, key + " 名称重复");
  }
  const notes = rows => rows.map(([name,description]) => "“" + name + "” — " + description).join("\n");
  const values = {...card,labels:notes(card.labels),examples:notes(card.examples)};
  function render(side) {
    const prompt = readTemplate(side).replace(/\{\{([a-z]+)\}\}/g, (_,key) => {
      check(Object.hasOwn(values,key), "未知参数 " + key);
      return values[key];
    });
    check(!prompt.includes("{{"), "模板存在未替换字段");
    return prompt;
  }
  return {number,rarity,front:render("front"),back:render("back")};
}

module.exports = {compile};
if (require.main === module) {
  try {
    const file = process.argv[2];
    if (!file) throw new Error("用法 node scripts/brief.cjs examples/001-1.json [--proof]");
    const card = JSON.parse(fs.readFileSync(file,"utf8"));
    const pair = compile(card,side=>fs.readFileSync(path.join(__dirname,"..","templates",side+".txt"),"utf8"));
    console.log("=== FRONT ===\n" + pair.front + "\n=== BACK ===\n" + pair.back);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
