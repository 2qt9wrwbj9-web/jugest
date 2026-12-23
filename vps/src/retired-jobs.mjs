// Job types whose code no longer exists. Anything still waiting must never reach a worker.
export const RETIRED_JOB_TYPES=Object.freeze(['HISTORICAL_COMPARE']);

export function cancelRetiredJobs(db,{nowIso}={}){
  if(!db?.prepare)throw new TypeError('db is required');
  if(typeof nowIso!=='string'||!nowIso)throw new TypeError('nowIso is required');
  const marks=RETIRED_JOB_TYPES.map(()=>'?').join(',');
  return Number(db.prepare(`UPDATE jobs SET state='cancelled',lease_owner=NULL,heartbeat_at=NULL,available_at=NULL,updated_at=?
    WHERE type IN (${marks}) AND state IN ('queued','leased','running','retry_wait')`).run(nowIso,...RETIRED_JOB_TYPES).changes);
}

// Stored results of the retired comparison, children first. Removed a little at a time so that
// saving new store data never waits; everything here can be recomputed from the store days.
const RETIRED_TABLES=Object.freeze([
  ['historical_comparison_snapshot_days',25],
  ['historical_comparison_days',200],
  ['historical_comparison_runs',50]
]);

export function purgeRetiredData(db){
  if(!db?.prepare)throw new TypeError('db is required');
  for(const [name,limit] of RETIRED_TABLES){
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))continue;
    const removed=Number(db.prepare(`DELETE FROM ${name} WHERE rowid IN (SELECT rowid FROM ${name} LIMIT ${limit})`).run().changes);
    if(!removed)db.exec(`DROP TABLE ${name}`);
    return {done:false,table:name,removed};
  }
  const marks=RETIRED_JOB_TYPES.map(()=>'?').join(',');
  const metrics=Number(db.prepare(`DELETE FROM analysis_task_metrics WHERE id IN (SELECT id FROM analysis_task_metrics WHERE task_kind IN (${marks}) LIMIT 500)`).run(...RETIRED_JOB_TYPES).changes);
  if(metrics)return {done:false,table:'analysis_task_metrics',removed:metrics};
  const jobs=Number(db.prepare(`DELETE FROM jobs WHERE id IN (SELECT id FROM jobs WHERE type IN (${marks}) LIMIT 100)`).run(...RETIRED_JOB_TYPES).changes);
  return {done:!jobs,table:'jobs',removed:jobs};
}
