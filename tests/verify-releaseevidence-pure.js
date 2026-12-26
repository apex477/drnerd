#!/usr/bin/env node
/**
 * Release evidence is judged against the release it is meant to certify (roadmap T26).
 *
 *   node tests/verify-releaseevidence-pure.js
 *
 * scripts/release-evidence.js decides whether a record of a run certifies a target's release: the right target,
 * project and commit, the required CI jobs on that commit, the build identity, provenance, every shipped file, each
 * stage the target needs, nothing private read by a public run, and a known-good version to roll back to.
 *
 * WHAT IT HOLDS IT TO.
 *   - Every invented case in tests/fixtures/release-evidence.json gets the verdict it names, for the reason it names,
 *     and the two complete records have no problem at all.
 *   - A public pass is never a private certificate, whatever else it holds.
 *   - The private stages are release-check.js's own steps, and the required jobs are jobs verify.yml defines.
 *   - The documented dry run exits 0 on the fixtures and prints no bare CERTIFIED; the command line exits 0 only for
 *     CERTIFIED, 1 otherwise, and 2 when it is not told the target, project and commit.
 *   - The module reads no export, no environment and no network: a public run needs nothing private.
 *   - The rollback steps never ask to clear what a device holds.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const RE = require('../scripts/release-evidence.js');
const FIX = JSON.parse(read('tests/fixtures/release-evidence.json'));
const CLI = path.join(ROOT, 'scripts', 'release-evidence.js');
const cli = args => spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: 'utf8' });
const problems = r => r.wrong.concat(r.unknown);

head('each invented case gets its verdict, for its reason');
ok('there are cases of all three verdicts', ['CERTIFIED', 'NOT CERTIFIED', 'INCOMPLETE'].every(v => FIX.cases.some(c => c.verdict === v)), FIX.cases.length + ' cases');
for (const c of FIX.cases) {
  const r = RE.judge(c.evidence, c.want);
  const all = problems(r);
  if (c.verdict === 'CERTIFIED') ok(c.name + ': CERTIFIED, with no problem', r.verdict === 'CERTIFIED' && all.length === 0, r.verdict + ' ' + all.length);
  else ok(c.name + ': ' + c.verdict + ', because ' + c.because, r.verdict === c.verdict && !!c.because && all.some(x => x.includes(c.because)), r.verdict + ' | ' + all.join('; ').slice(0, 160));
}

head('a public pass is never a private certificate');
{
  const good = FIX.cases.find(c => c.name === 'a complete public record');
  const asPrivate = RE.judge(good.evidence, { ...good.want, target: 'private', project: 'systole' });
  ok('the complete public record, offered for the private release, is NOT CERTIFIED', asPrivate.verdict === 'NOT CERTIFIED' && asPrivate.wrong.some(x => /cannot certify a private release/.test(x)), asPrivate.verdict);
  const dressed = JSON.parse(JSON.stringify(good.evidence));
  dressed.target = 'private'; dressed.project = 'systole';
  const r = RE.judge(dressed, { target: 'private', project: 'systole', sha: good.want.sha });
  ok('and relabelled private it still lacks every private stage and provenance', r.verdict !== 'CERTIFIED'
    && RE.STAGES.private.filter(s => !RE.STAGES.public.includes(s)).every(s => r.unknown.some(x => x.includes('stage ' + s))) && r.unknown.some(x => /sourceDigest/.test(x)), r.verdict);
  const nothing = RE.judge(null, null);
  ok('no evidence and no release is NOT CERTIFIED, not a crash', nothing.verdict === 'NOT CERTIFIED');
}

head('the lists are the repository\'s own');
{
  const gate = read('scripts/release-check.js');
  const block = gate.slice(gate.indexOf('const STEPS = ['), gate.indexOf('\n];', gate.indexOf('const STEPS = [')));
  const steps = [...block.matchAll(/\{ id: '([a-z]+)'/g)].map(m => m[1]);
  ok('the private stages are release-check.js\'s steps, in its order', steps.length > 0 && JSON.stringify(steps) === JSON.stringify(RE.STAGES.private), steps.join(','));
  const yml = read('.github/workflows/verify.yml');
  ok('each required job is a job verify.yml defines', RE.REQUIRED_JOBS.every(j => new RegExp('^  ' + j + ':\\s*$', 'm').test(yml)), RE.REQUIRED_JOBS.join(','));
  ok('and the public build has the target check its docs name', /--check-target/.test(read('scripts/build-public.js')) && RE.STAGES.public.includes('check-target'));
}

head('the documented dry run, and the command line');
{
  const dry = cli(['--dry-run']);
  ok('the dry run exits 0 on the invented cases and says it is a dry run', dry.status === 0 && /^DRY RUN/m.test(dry.stdout), 'exit ' + dry.status);
  ok('and prints no bare CERTIFIED line', !/^\s*CERTIFIED\s*$/m.test(dry.stdout));
  ok('it reports every case', (dry.stdout.match(/as expected/g) || []).length === FIX.cases.length);
  ok('the dry run is the one docs/BUILD.md documents', read('docs/BUILD.md').includes('node scripts/release-evidence.js --dry-run'));
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'relev-'));
  try {
    const write = (n, o) => { const f = path.join(tmp, n); fs.writeFileSync(f, JSON.stringify(o)); return f; };
    const pub = FIX.cases.find(c => c.name === 'a complete public record');
    const stale = FIX.cases.find(c => c.name === 'a stale commit');
    const skip = FIX.cases.find(c => c.name === 'a required stage skipped');
    const w = c => ['--target', c.want.target, '--project', c.want.project, '--sha', c.want.sha];
    const priv=FIX.cases.find(c=>c.name==='a complete private record');
    ok('an unreported private input exits 1',cli([write('missing.json',{...priv.evidence,inputs:undefined}),...w(priv)]).status===1);
    const good = cli([write('good.json', pub.evidence), ...w(pub)]);
    ok('a complete record exits 0 and prints CERTIFIED and its checklist', good.status === 0 && /^CERTIFIED$/m.test(good.stdout) && /Checklist for a public release/.test(good.stdout), 'exit ' + good.status);
    ok('a stale one exits 1', cli([write('stale.json', stale.evidence), ...w(stale)]).status === 1);
    ok('an incomplete one exits 1', cli([write('skip.json', skip.evidence), ...w(skip)]).status === 1);
    ok('without a target, project and commit it refuses, exit 2', cli([write('good2.json', pub.evidence)]).status === 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

head('it needs nothing private, and rolls back without clearing a device');
{
  const code = blankComments(read('scripts/release-evidence.js'));
  ok('the module reads no export, environment or network', !/process\.env|SYSTOLE_SRC|['"`]source\/|require\(['"](https?|net|child_process)['"]\)|fetch\(/.test(code));
  const good = FIX.cases.find(c => c.name === 'a complete private record');
  const r = RE.judge(good.evidence, good.want);
  ok('the rollback names the known-good commit and build, and the schema each reads', r.rollback.sha === good.evidence.rollback.sha && r.rollback.build === good.evidence.rollback.build && /same package schema/.test(r.rollback.schema));
  ok('its steps deploy anew and never clear site data, caches or IndexedDB',
    r.rollback.steps.length >= 3 && r.rollback.steps.some(s => /new deployment/.test(s)) && r.rollback.steps.some(s => /^Do not clear/.test(s))
      && !r.rollback.steps.some(s => /^(?!Do not).*\b(clear|delete|wipe)\b/i.test(s)));
  const record=good.evidence;
  for(const [label,change] of [
    ['missing private input', {inputs:undefined}],['absent export',{inputs:{privateExport:false}}],
    ['overcount',{coverage:{...record.coverage,hashed:record.coverage.listed+1}}],
    ['invalid package',{schema:{package:-1}}],['invalid rollback',{rollback:{...record.rollback,schema:0}}]
  ])ok(label+' cannot certify',RE.judge({...record,...change},good.want).verdict!=='CERTIFIED');
  const bumped = JSON.parse(JSON.stringify(good.evidence)); bumped.schema.package = 2;
  ok('a schema bump is recorded as a package the known-good code refuses', /refused by the known-good code/.test(RE.judge(bumped, good.want).rollback.schema));
  ok('each target\'s checklist names its stages', ['public', 'private'].every(t => RE.STAGES[t].every(s => RE.checklist(t).join(' ').includes(s))));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
