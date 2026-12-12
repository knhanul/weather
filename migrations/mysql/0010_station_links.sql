-- 1단계 지점 확대(8 -> 24곳)와 유사 지역 연결 표 (2026-12-12). 새 표·새 칸만 추가 — observations_* 행은 건드리지 않는다.
-- data_mode: 'full'(시간+일자료) | 'daily_only'(일자료만, 2단계 71곳용).
-- weather_station_links: 자기 지점 자료가 비는 이야기·과거 비교에만 쓰는 유사 지점 순위. 실황·예보·실제 관측 기록에는 쓰지 않는다.
-- is_manual=1 행은 유사도 계산 스크립트가 덮어쓰지 않는다.
-- 새 16곳은 enabled=0 으로 넣고, 백필이 끝난 지점부터 켠다(백필 중 미리 계산이 계속 다시 도는 것을 막기 위해).
CREATE TABLE IF NOT EXISTS weather_station_links (
  station_id VARCHAR(16) NOT NULL,
  proxy_station_id VARCHAR(16) NOT NULL,
  priority TINYINT NOT NULL DEFAULT 1,
  purpose VARCHAR(16) NOT NULL DEFAULT 'all',
  distance_km DECIMAL(7,1) NULL,
  similarity_score DECIMAL(6,4) NULL,
  note VARCHAR(255) NULL,
  is_manual TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NULL,
  PRIMARY KEY (station_id, purpose, priority),
  KEY idx_links_proxy (proxy_station_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
ALTER TABLE weather_stations ADD COLUMN data_mode VARCHAR(16) NOT NULL DEFAULT 'full';
INSERT IGNORE INTO weather_stations (station_id, station_name, region, enabled, favorite, data_mode) VALUES
  ('98', '동두천', '경기북부', 0, 0, 'full'),
  ('99', '파주', '경기북부', 0, 0, 'full'),
  ('95', '철원', '강원', 0, 0, 'full'),
  ('101', '춘천', '강원', 0, 0, 'full'),
  ('105', '강릉', '강원', 0, 0, 'full'),
  ('114', '원주', '강원', 0, 0, 'full'),
  ('131', '청주', '충청', 0, 0, 'full'),
  ('129', '서산', '충청', 0, 0, 'full'),
  ('146', '전주', '전라', 0, 0, 'full'),
  ('165', '목포', '전라', 0, 0, 'full'),
  ('168', '여수', '전라', 0, 0, 'full'),
  ('136', '안동', '경상', 0, 0, 'full'),
  ('138', '포항', '경상', 0, 0, 'full'),
  ('152', '울산', '경상', 0, 0, 'full'),
  ('155', '창원', '경상', 0, 0, 'full'),
  ('189', '서귀포', '제주', 0, 0, 'full');
