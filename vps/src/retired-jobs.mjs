// Job types whose code no longer exists. Anything still waiting must never reach a worker.
export const RETIRED_JOB_TYPES=Object.freeze(['HISTORICAL_COMPARE']);

export function cancelRetiredJobs(db,{nowIso}={}){
  if(!db?.prepare)throw new TypeError('db is required');
  if(typeof nowIso!=='string'||!nowIso)throw new TypeError('nowIso is required');
  const marks=RETIRED_JOB_TYPES.map(()=>'?').join(',');
  return Number(db.prepare(`UPDATE jobs SET state='cancelled',lease_owner=NULL,heartbeat_at=NULL,available_at=NULL,updated_at=?
    WHERE type IN (${marks}) AND state IN ('queued','leased','running','retry_wait')`).run(nowIso,...RETIRED_JOB_TYPES).changes);
}
