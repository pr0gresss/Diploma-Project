-- A separate gate from quiz generation; stale RUNNING jobs are already expired
-- by ProcessingJobsRepository.recoverStaleJobs after 15 minutes.
CREATE UNIQUE INDEX processing_jobs_one_active_guide_generation
  ON processing_jobs (material_id)
  WHERE job_type = 'GENERATE_GUIDE' AND status IN ('QUEUED', 'RUNNING');
