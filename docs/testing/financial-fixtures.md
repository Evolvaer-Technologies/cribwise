# KW-101 · Financial fixtures

GBP per person. At a6c8c06 the catalogue adds separately rounded rent and bills in pence and multiplies by weeks. Deposits remain separate. Run from repository root with installed TypeScript. This command transpiles selected existing declarations in memory. Source delimiters are specific to this revision.

```sh
node <<'NODE'
const fs=require('fs'),ts=require('typescript'),read=p=>fs.readFileSync('apps/web/app/'+p+'.tsx','utf8')
const a=read('flat-demo'),b=read('compare/comparison-insight')
const src=a.slice(a.indexOf('export type House'),a.indexOf('function useDemoState'))+b.slice(b.indexOf('export function weeklyTotal'),b.indexOf('const labels'))
const m={};new Function('exports',ts.transpile(src,{module:ts.ModuleKind.CommonJS}))(m)
const [x,y]=m.examples,w=m.weeklyTotal,t=m.total
require('assert').deepStrictEqual([w(x),t(x),w(y),t(y),w(y)-w(x),t(x)-t(y),x.weeks-y.weeks],[142,7242,146,6424,4,818,7])
console.log(m.money(w({...x,rent:142.01})),m.money(w(x)))
NODE
```

**Observed** exit 0. Oak House £142 rent + £0 included = £142 weekly × 51 = £7,242. The Mill £128 + £18 = £146 weekly × 44 = £6,424 (£5,632 rent + £792 bills). Oak is £4 cheaper weekly. The Mill costs £818 less and covers seven fewer weeks. Browser chart text also showed both totals. The three-home preview compares The Mill with runner-up Victoria Court, so its £461 gap is correct for that selection.

**Audit discrepancy** — the formatter returned £142.01 and £142. It suppresses unnecessary decimals and preserves pence in this probe. No calculation changed.

## Additional manual cases · expected, unexecuted

Use /create with two named places and open Plan costs after saving. Unless specified, set each to £100 weekly for 10 weeks, bills included, no deposit or journey. Change only the indicated field. Catalogue cases use a synthetic House object with weeklyTotal and total above.

| Case | Inputs | Expected check |
|---|---|---|
|Unknown bills|A unknown, blank estimate, then £12|Rent £1,000. Combined cost unavailable until estimate, then £1,120. Reopening should lose temporary estimate.|
|Included|A included, blank estimate|£1,000 combined. Extra £5 estimate would yield £1,050.|
|Zero additional|A excluded, explicitly enter 0|£1,000 combined. Keep excluded label. Catalogue numeric 0 instead implies included.|
|Unknown deposit|A blank, B £50|A unknown, never rank as £0. Both contract costs £1,000.|
|Recoverable deposit|A £250, B £600, assume fully returned|Both £1,000 spend. Show deposits separately. Repayment timing is unmodelled.|
|Identical prices|Both default|Equal weekly and term amounts. For catalogue explanation use two identical costs and expect joint winners.|
|Missing journey|Destination Station, A 12 min walk, B blank|No numerical journey winner.|
|Different modes|Station, A 12 min walk, B 24 min bus|Private pair summary warns modes differ. No like-for-like saving.|
|Same mode control|Station, A 12 min walk, B 24 min walk|A 12 minutes shorter.|

Private planner and pair facts live in apps/web/app/my-comparisons/[id]/local-comparison-view.tsx. Unknown and excluded are categorical there. Do not map missing amounts to a zero catalogue value.
