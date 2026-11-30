/**
 * 对比：盘中监控场景下 --stream 的影响
 *
 * 盘中监控的扫描命令是：
 *   --start=当天 --end=当天 --th=20 --md=1 --rc=25 --no-dif --period=15
 *   --daily-hj10-down=false --daily-macd-down=false
 *
 * 本脚本对比加/不加 --stream 和 --sort=score 的实际差异
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';

function runScan(label, extraArgs, outDir) {
  fs.rmSync(outDir, { recursive: true, force: true });
  const args = [
    '--max-old-space-size=7168', 'hj-pivot-scanner.mjs',
    '--start=2026-11-27', '--end=2026-11-27',
    '--th=20', '--md=1', '--rc=25', '--no-dif', '--period=15',
    '--daily-hj10-down=false', '--daily-macd-down=false',
    ...extraArgs,
    `--out=${outDir}`,
  ];
  const t0 = Date.now();
  let output = '';
  try {
    output = execSync(`node ${args.join(' ')}`, {
      encoding: 'utf8', timeout: 600000, maxBuffer: 50 * 1024 * 1024,
    });
  } catch (e) {
    output = (e.stdout ?? '') + (e.stderr ?? '');
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

  const hitLine = output.split('\n').find((l) => l.includes('符合条件'));
  const gradeLine = output.split('\n').find((l) => l.includes('综合评级'));
  const streamLine = output.split('\n').find((l) => l.includes('流式'));
  const memLine = output.split('\n').find((l) => l.includes('堆上限'));

  // 读 CSV 检查排序
  let order = '—';
  const files = fs.readdirSync(outDir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
  if (files.length) {
    const txt = fs.readFileSync(`${outDir}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '');
    const lines = txt.split(/\r?\n/).filter(Boolean);
    if (lines.length > 1) {
      // 简单解析首列和评级列
      const h = lines[0].split(',');
      const gi = h.indexOf('跌幅评级');
      const ti = h.indexOf('买入时间');
      const grades = [];
      for (let i = 1; i < Math.min(lines.length, 6); i += 1) {
        const cols = lines[i].split(',');
        grades.push(cols[gi] ?? '?');
      }
      order = `前5条评级: ${grades.join(',')}`;
    }
  }

  return { label, elapsed, hitLine, gradeLine, streamLine, memLine, order, rows: files.length ? '有' : '无' };
}

console.log('='.repeat(96));
console.log('盘中监控场景对比（2026-11-27 单日）');
console.log('='.repeat(96));
console.log('');

fs.rmSync('_t1', { recursive: true, force: true });
fs.rmSync('_t2', { recursive: true, force: true });

const r1 = runScan('当前配置（无 stream/score）', [], '_t1');
console.log('【A】当前配置');
console.log(`  耗时: ${r1.elapsed} 秒`);
console.log(`  ${r1.hitLine?.trim() ?? '(无)'}`);
console.log(`  ${r1.gradeLine?.trim() ?? ''}`);
console.log(`  排序: ${r1.order}`);
console.log('');

const r2 = runScan('加 --stream --sort=score', ['--stream', '--sort=score'], '_t2');
console.log('【B】加 --stream --sort=score');
console.log(`  耗时: ${r2.elapsed} 秒`);
console.log(`  ${r2.hitLine?.trim() ?? '(无)'}`);
console.log(`  ${r2.gradeLine?.trim() ?? ''}`);
console.log(`  ${r2.streamLine?.trim() ?? ''}`);
console.log(`  排序: ${r2.order}`);
console.log('');

// 对比结果
console.log('='.repeat(96));
console.log('对比结论');
console.log('='.repeat(96));
const n1 = Number((r1.hitLine ?? '').match(/(\d+)\s*条/)?.[1] ?? 0);
const n2 = Number((r2.hitLine ?? '').match(/(\d+)\s*条/)?.[1] ?? 0);
console.log(`  信号数: 当前 ${n1} 条  →  加参数 ${n2} 条  ${n1 === n2 ? '✔ 一致' : '⚠️ 不一致'}`);
console.log(`  耗时: ${r1.elapsed}s → ${r2.elapsed}s`);
console.log(`  排序: A=${r1.order}`);
console.log(`        B=${r2.order}`);

fs.rmSync('_t1', { recursive: true, force: true });
fs.rmSync('_t2', { recursive: true, force: true });
