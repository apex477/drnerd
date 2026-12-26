#!/usr/bin/env node
'use strict';
/*
 * Release evidence, judged against the release it is meant to certify (roadmap T26).
 *
 *   node scripts/release-evidence.js <evidence.json> --target public|private --project <name> --sha <40 hex>
 *   node scripts/release-evidence.js --dry-run       # every invented fixture, judged, against what each should get
 *
 * scripts/release-check.js measures one build and writes what it measured. It does not ask whether that evidence is
 * for the release in hand: the right project, the candidate commit, the CI jobs on that commit, the build identity
 * the files carry, where they came from, and whether every file that ships was accounted for. A green run of the
 * public build, or of last week's commit, read as this week's private release is the overclaim release-check's
 * header forbids, one level up. This judges the record; it runs nothing, reads no export and needs no credential.
 *
 * THREE OUTCOMES, as release-check has (and for the same reason):
 *   CERTIFIED      the evidence is for this target, project and commit, and every required job, stage and file is accounted for
 *   NOT CERTIFIED  something is wrong: another target, project or commit, a dirty build, a failed job or stage, a file
 *                  shipped unhashed, or a public run that read a private input
 *   INCOMPLETE     nothing is wrong, but something is unknown: a required job or stage missing or skipped, coverage or
 *                  provenance not recorded, or no known-good version to roll back to
 * Exit 0 only for CERTIFIED (and for a dry run whose fixtures each got the verdict they name).
 *
 * THE EVIDENCE (docs/BUILD.md, "Release evidence by target"), as JSON:
 *   target, project, sha                    what the evidence claims to be for
 *   ci: { sha, jobs: { <job id>: 'success' | 'failure' | 'skipped' | 'cancelled' } }
 *   build: { id, commit, dirty }            the identity the shipped files carry (window.SYSTOLE_BUILD and sw.js)
 *   provenance                              public: { inventory } (sha-256 of public-inventory.json);
 *                                           private: { sourceDigest, distRoot } (build/release-report.md)
 *   coverage: { listed, hashed, unlisted }  the files that ship, the files hashed, and files found but not listed
 *   stages: { <stage>: 'PASS' | 'FAIL' | 'SKIP' }
 *   inputs: { privateExport, credentials }  what the run read; a public run reads neither
 *   rollback: { sha, build, schema }, schema: { package }   the known-good version, and the package schema each reads
 */
const fs = require('fs');
const path = require('path');

/* The jobs branch protection requires on master (AGENTS.md, "Boundaries"), by their job ids in verify.yml. */
const REQUIRED_JOBS = ['syntax', 'logic', 'build-guard', 'browser-done'];
/* Each target's stages. The private ones are release-check.js's STEPS, in its order; verify-releaseevidence-pure
   holds the two lists together. The public ones are the public build's own: the leak guard, the build with its
   inventory, and the target check that is run with the exact project and folder handed to Wrangler. */
const STAGES = {
  private: ['source', 'leakguard', 'build', 'extract', 'pwabuild', 'chromium', 'pwa', 'webkit'],
  public: ['leakguard', 'build-public', 'check-target'],
};
const PRIVATE_PROJECT = 'systole';
const HEX = n => new RegExp('^[0-9a-f]{' + n + '}$');
const isCount = v => Number.isSafeInteger(v) && v >= 0;

function judge(ev, want) {
  const wrong = [], unknown = [];
  const e = ev && typeof ev === 'object' ? ev : {};
  const w = want && typeof want === 'object' ? want : {};

  /* What it is for. */
  if (w.target !== 'public' && w.target !== 'private') wrong.push('the release names no target (public or private)');
  else if (e.target !== w.target) wrong.push(e.target === 'public' && w.target === 'private'
    ? 'a public run cannot certify a private release' : 'the evidence is for another target');
  if (!w.project || e.project !== w.project) wrong.push('the evidence is for another project');
  else if (w.target === 'public' && e.project === PRIVATE_PROJECT) wrong.push('a public release cannot go to the private project');
  else if (w.target === 'private' && e.project !== PRIVATE_PROJECT) wrong.push('a private release goes only to the private project');
  if (!HEX(40).test(String(w.sha || ''))) wrong.push('the release names no full candidate commit');
  else if (e.sha !== w.sha) wrong.push('the evidence is for another commit');

  /* The CI run on that commit. */
  const ci = e.ci && typeof e.ci === 'object' ? e.ci : null;
  if (!ci) unknown.push('no CI run recorded');
  else {
    if (ci.sha !== w.sha) wrong.push('the CI run is for another commit');
    const jobs = ci.jobs && typeof ci.jobs === 'object' ? ci.jobs : {};
    for (const j of REQUIRED_JOBS) {
      const s = jobs[j];
      if (s === 'success') continue;
      if (s === 'failure') wrong.push('required job ' + j + ' failed');
      else unknown.push('required job ' + j + ' ' + (s === undefined ? 'missing' : 'did not run to success (' + String(s).slice(0, 12) + ')'));
    }
  }

  /* The identity the shipped files carry. */
  const b = e.build && typeof e.build === 'object' ? e.build : null;
  if (!b || !b.id || !b.commit) unknown.push('no build identity recorded');
  else {
    if (!HEX(16).test(String(b.id))) wrong.push('the build id is not a build id');
    if (!/^[0-9a-f]{7,40}$/.test(String(b.commit)) || !String(w.sha || '').startsWith(String(b.commit))) wrong.push('the build was made from another commit');
    if (b.dirty !== false) (b.dirty === true ? wrong : unknown).push(b.dirty === true ? 'the build was made from uncommitted changes' : 'whether the build was clean is not recorded');
  }

  /* Where it came from. */
  const p = e.provenance && typeof e.provenance === 'object' ? e.provenance : {};
  const fields = w.target === 'public' ? [['inventory', 64]] : [['sourceDigest', 16], ['distRoot', 16]];
  for (const [k, n] of fields) {
    if (p[k] === undefined || p[k] === null || p[k] === '') unknown.push('provenance ' + k + ' not recorded');
    else if (!HEX(n).test(String(p[k]))) wrong.push('provenance ' + k + ' is malformed');
  }

  /* Every file that ships, accounted for. */
  const c = e.coverage && typeof e.coverage === 'object' ? e.coverage : null;
  if (!c || !isCount(c.listed) || !isCount(c.hashed) || !isCount(c.unlisted)) unknown.push('artifact coverage unknown');
  else {
    if (c.listed === 0) unknown.push('artifact coverage lists no files');
    if (c.hashed > c.listed) wrong.push('more files hashed than listed');
    if (c.hashed < c.listed) wrong.push((c.listed - c.hashed) + ' shipped file(s) not hashed');
    if (c.unlisted > 0) wrong.push(c.unlisted + ' file(s) found that the build did not list');
  }

  /* The stages this target needs. */
  const st = e.stages && typeof e.stages === 'object' ? e.stages : {};
  for (const s of STAGES[w.target] || []) {
    if (st[s] === 'PASS') continue;
    if (st[s] === 'FAIL') wrong.push('stage ' + s + ' failed');
    else unknown.push('stage ' + s + ' ' + (st[s] === 'SKIP' ? 'skipped' : 'missing'));
  }

  /* A public run reads nothing private. */
  if (w.target === 'public') {
    const i = e.inputs && typeof e.inputs === 'object' ? e.inputs : null;
    if (!i || typeof i.privateExport !== 'boolean' || !Array.isArray(i.credentials)) unknown.push('what the public run read is not recorded');
    else {
      if (i.privateExport) wrong.push('the public run read the private export');
      if (i.credentials.length) wrong.push('the public run needed ' + i.credentials.length + ' private credential(s)');
    }
  }

  if (w.target === 'private') {
    if (!e.inputs || typeof e.inputs.privateExport !== 'boolean') unknown.push('private export usage not recorded');
    else if (!e.inputs.privateExport) wrong.push('private build did not read the export');
  }

  /* What to go back to, and whether it reads what is on the device. */
  const r = e.rollback && typeof e.rollback === 'object' ? e.rollback : null;
  const rollback = { sha: null, build: null, schema: 'unknown', steps: [] };
  if (!r || !HEX(40).test(String(r.sha || '')) || !HEX(16).test(String(r.build || ''))) unknown.push('no known-good version to roll back to');
  else {
    rollback.sha = r.sha; rollback.build = r.build;
    if (r.sha === w.sha) unknown.push('the known-good version is the candidate itself');
    const now = e.schema && e.schema.package, then = r.schema;
    if (!Number.isInteger(now) || !Number.isInteger(then)) unknown.push('package schema compatibility unknown');
    else if (!isCount(now) || !isCount(then) || !now || !then) wrong.push('invalid package schema');
    else rollback.schema = now === then ? 'same package schema (' + now + ')' : 'package schema ' + then + ' then, ' + now + ' now: a package made now is refused by the known-good code';
    rollback.steps = [
      'Check out ' + r.sha.slice(0, 12) + ' in a clean worktree; build it the way this target is built.',
      'Confirm its build id is ' + r.build + ' before deploying it.',
      'Deploy it to ' + (e.project || 'the same project') + ' as a new deployment; leave this one in the history.',
      'Do not clear site data, caches or IndexedDB: banks and study progress stay on each device, and the worker replaces only its own caches.',
    ];
  }

  const verdict = wrong.length ? 'NOT CERTIFIED' : unknown.length ? 'INCOMPLETE' : 'CERTIFIED';
  return { verdict, wrong, unknown, rollback };
}

/* The checklist a target's release goes through, as text: what judge() asks of its evidence. */
function checklist(target) {
  const stages = STAGES[target];
  if (!stages) return [];
  return [
    'Target ' + target + ', project ' + (target === 'private' ? PRIVATE_PROJECT : 'the reviewed public project, never ' + PRIVATE_PROJECT) + '.',
    'The candidate commit, in full; the CI run on that commit, with ' + REQUIRED_JOBS.join(', ') + ' each a success.',
    'The build identity the shipped files carry: its id, the commit it was made from, made clean.',
    target === 'public' ? 'Provenance: the sha-256 of public-inventory.json.' : 'Provenance: the source digest and the dist root from build/release-report.md.',
    'Coverage: every shipped file listed and hashed, and nothing found that was not listed.',
    'Stages: ' + stages.join(', ') + ', each PASS.',
    target === 'public' ? 'Inputs: no private export, no private credential.' : 'Inputs: the export, on the owner\'s machine only.',
    'Rollback: a known-good commit and build id, and the package schema each reads.',
  ];
}

module.exports = { judge, checklist, REQUIRED_JOBS, STAGES };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const opt = f => { const i = argv.indexOf(f); return i < 0 ? undefined : argv[i + 1]; };
  const print = (name, r) => {
    console.log((name ? name + ': ' : '') + r.verdict);
    for (const x of r.wrong) console.log('  ✗ ' + x);
    for (const x of r.unknown) console.log('  – ' + x);
    if (r.rollback.sha) { console.log('  rollback to ' + r.rollback.sha.slice(0, 12) + ' (build ' + r.rollback.build + '), ' + r.rollback.schema); for (const s of r.rollback.steps) console.log('    · ' + s); }
  };
  if (argv.includes('--dry-run')) {
    /* Invented evidence only: every case in the fixture, judged, and held to the verdict it names. */
    const cases = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tests', 'fixtures', 'release-evidence.json'), 'utf8')).cases;
    let mismatched = 0;
    console.log('DRY RUN — invented evidence; nothing here certifies a release.\n');
    for (const c of cases) {
      const r = judge(c.evidence, c.want);
      const as = r.verdict === c.verdict;
      if (!as) mismatched++;
      console.log((as ? '  as expected  ' : '  UNEXPECTED   ') + c.name + ': ' + r.verdict + (as ? '' : ' (fixture says ' + c.verdict + ')'));
    }
    console.log('\n' + (cases.length - mismatched) + ' of ' + cases.length + ' invented cases got the verdict they name.');
    process.exit(mismatched ? 1 : 0);
  }
  const file = argv.find(a => !a.startsWith('--') && !['--target', '--project', '--sha'].includes(argv[argv.indexOf(a) - 1]));
  const want = { target: opt('--target'), project: opt('--project'), sha: opt('--sha') };
  if (!file || !want.target || !want.project || !want.sha) {
    console.error('usage: node scripts/release-evidence.js <evidence.json> --target public|private --project <name> --sha <40 hex>\n       node scripts/release-evidence.js --dry-run');
    process.exit(2);
  }
  let ev;
  try { ev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error('the evidence could not be read as JSON (' + (e.code || 'parse error') + ')'); process.exit(2); }
  console.log('Checklist for a ' + want.target + ' release:');
  for (const l of checklist(want.target)) console.log('  · ' + l);
  console.log('');
  const r = judge(ev, want);
  print('', r);
  process.exit(r.verdict === 'CERTIFIED' ? 0 : 1);
}
