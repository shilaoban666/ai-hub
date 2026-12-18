-- 064: AI Infra observability and gateway traffic policy.
-- The API also creates these tables on startup (Base.metadata.create_all); this file is for
-- deployments that run schema changes ahead of the release.

CREATE TABLE IF NOT EXISTS model_gateway_traces (
  id BIGINT NOT NULL AUTO_INCREMENT,
  run_id VARCHAR(32) NULL,
  model_id INT NULL,
  model_name VARCHAR(100) NULL,
  provider_request_id VARCHAR(200) NULL,
  stream TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'ok',
  http_status INT NULL,
  error_code VARCHAR(100) NULL,
  latency_ms INT NOT NULL DEFAULT 0,
  ttft_ms INT NULL,
  input_tokens BIGINT NOT NULL DEFAULT 0,
  output_tokens BIGINT NOT NULL DEFAULT 0,
  cache_read_tokens BIGINT NOT NULL DEFAULT 0,
  origin VARCHAR(20) NOT NULL DEFAULT 'live',
  started_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY ix_model_gateway_traces_run_id (run_id),
  KEY ix_model_gateway_traces_model_id (model_id),
  KEY ix_model_gateway_traces_origin (origin),
  KEY ix_model_gateway_traces_started_at (started_at),
  KEY ix_gateway_traces_model_started (model_id, started_at),
  KEY ix_gateway_traces_status_started (status, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS infra_model_policies (
  model_id INT NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  rpm_limit INT NOT NULL DEFAULT 0,
  note VARCHAR(200) NULL,
  updated_by INT NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (model_id),
  CONSTRAINT fk_infra_model_policies_model FOREIGN KEY (model_id) REFERENCES ai_models (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
