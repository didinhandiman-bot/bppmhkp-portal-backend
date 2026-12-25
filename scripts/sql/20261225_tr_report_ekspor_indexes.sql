-- Optimasi indeks tabel tr_report_ekspor (report_siapmutu).
-- Target: endpoint SMKHP kpi-summary, monthly-trends, top-destinations,
-- top-commodities-traders, dan transactions.
-- Idempotent: index hanya ditambahkan bila belum ada.

DELIMITER $$

DROP PROCEDURE IF EXISTS add_report_ekspor_index$$
CREATE PROCEDURE add_report_ekspor_index(
  IN idx_name VARCHAR(64),
  IN idx_columns VARCHAR(1000)
)
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'tr_report_ekspor'
      AND index_name = idx_name
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `tr_report_ekspor` ADD INDEX `', idx_name, '` (', idx_columns, ')');
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$

DELIMITER ;

CALL add_report_ekspor_index('idx_report_ekspor_tgl_upt', '`tanggal_smkhp`, `kode_upt`');
CALL add_report_ekspor_index('idx_report_ekspor_upt_tgl', '`kode_upt`, `tanggal_smkhp`');
CALL add_report_ekspor_index('idx_report_ekspor_tgl', '`tanggal_smkhp`');
CALL add_report_ekspor_index('idx_report_ekspor_negara_tgl', '`negara_tujuan`, `tanggal_smkhp`');
CALL add_report_ekspor_index('idx_report_ekspor_metrics', '`tanggal_smkhp`, `kode_upt`, `nilai_rupiah`, `kurs_usd`, `netto`');
CALL add_report_ekspor_index('idx_report_ekspor_upi_tgl', '`nama_upi`, `tanggal_smkhp`, `kode_upt`');
CALL add_report_ekspor_index('idx_report_ekspor_month_cover', '`tanggal_smkhp`, `kode_upt`, `tahun`, `bulan`, `nomor_aju`, `netto`, `nilai_rupiah`');
CALL add_report_ekspor_index('idx_report_ekspor_dest_cover', '`tanggal_smkhp`, `kode_upt`, `kode_negara_partner`, `negara_tujuan`, `nilai_rupiah`, `netto`');
CALL add_report_ekspor_index('idx_report_ekspor_comm_group', '`kel_ikan`, `tanggal_smkhp`, `kode_upt`, `nilai_rupiah`, `netto`');
CALL add_report_ekspor_index('idx_report_ekspor_trader_cover', '`tanggal_smkhp`, `kode_upt`, `kode_trader`, `nama_trader`, `nomor_aju`, `nilai_rupiah`, `netto`');

DROP PROCEDURE IF EXISTS add_report_ekspor_index;

ANALYZE TABLE tr_report_ekspor;
