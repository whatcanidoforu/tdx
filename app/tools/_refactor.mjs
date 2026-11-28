/** 重构扫描流程：把 scanOne 提到流式分支之前，删除重复的旧流式分支 */
import fs from 'node:fs';

const file = 'hj-pivot-scanner.mjs';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);

// 找 scanOne 块（含前面注释）
let scanStart = -1;
let scanEnd = -1;
for (let i = 500; i < 720; i += 1) {
  if (lines[i] && lines[i].includes('扫描单只股票，命中则把结果 push 进 hits')) {
    // 注释起点在前面一行的 /** 
    scanStart = i - 1;
  }
  if (scanStart >= 0 && scanEnd < 0 && lines[i] === '  };') {
    scanEnd = i;
  }
}
if (scanStart < 0 || scanEnd < 0) {
  console.error('找不到 scanOne 块');
  process.exit(1);
}
console.log(`scanOne 块: 第 ${scanStart + 1} ~ ${scanEnd + 1} 行`);

// 找旧的流式分支（要删除）
let oldStart = -1;
let oldEnd = -1;
for (let i = scanEnd + 1; i < 760; i += 1) {
  if (lines[i] && lines[i].includes('===== 流式模式：边读边扫，不保留全量 K 线（省内存）=====')) {
    oldStart = i;
  }
  if (oldStart >= 0 && oldEnd < 0 && lines[i] && lines[i].includes('candidates.length = 0;')) {
    oldEnd = i + 1;   // 包含后面的 }
  }
}
if (oldStart < 0 || oldEnd < 0) {
  console.error('找不到旧流式分支');
  process.exit(1);
}
console.log(`旧流式分支: 第 ${oldStart + 1} ~ ${oldEnd + 1} 行`);

// 提取 scanOne 块
const scanBlock = lines.slice(scanStart, scanEnd + 1);

// 找插入点：流式模式（优先判断）注释之前
let insertAt = -1;
for (let i = 500; i < scanStart; i += 1) {
  if (lines[i] && lines[i].includes('===== 流式模式（优先判断）')) {
    insertAt = i;
    break;
  }
}
if (insertAt < 0) {
  console.error('找不到插入点');
  process.exit(1);
}
console.log(`插入点: 第 ${insertAt + 1} 行`);

// 重建：先删旧块，再删 scanOne，再在 insertAt 插入
// 注意行号会变化，从后往前删
let out = [...lines];
out.splice(oldStart, oldEnd - oldStart + 1);       // 删旧流式分支
out.splice(scanStart, scanEnd - scanStart + 1);    // 删 scanOne 原位置
out.splice(insertAt, 0, ...scanBlock, '');         // 插到前面

fs.writeFileSync(file, out.join('\n'), 'utf8');
console.log('完成');
