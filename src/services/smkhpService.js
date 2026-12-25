import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import ExportRepository from '../repositories/smkhpRepository.js';
import UptMasterService from './uptMasterService.js';
import { AppError } from '../errors/appError.js';
import { groupProduct } from '../utils/exportGrouping.js';
import { TRANSACTION_UPT_CODE_COLUMN, TRANSACTION_UPT_NAME_COLUMN } from '../utils/uptCode.js';

const TRANSACTION_NUMERIC_FIELDS = [
  'netto',
  'jumlah',
  'nilai_per_satuan',
  'nilai_rupiah',
  'kurs_usd',
];

const TRANSACTION_DATE_FIELDS = ['tanggal_aju', 'tanggal_smkhp', 'tanggal_berangkat'];

const EXPORT_BATCH_SIZE = 1000;

/** Definisi kolom Excel: seluruh kolom tabel transaksi + nilai USD terhitung. */
const EXCEL_COLUMNS = [
  { key: 'id', header: 'ID', width: 10 },
  { key: 'nomor_aju', header: 'Nomor Aju', width: 22 },
  { key: 'kode_upt', header: 'Kode UPT', width: 10 },
  { key: 'nama_upt', header: 'Nama UPT', width: 30 },
  { key: 'kode_trader', header: 'Kode Trader', width: 14 },
  { key: 'nama_trader', header: 'Nama Trader', width: 30 },
  { key: 'alamat_trader', header: 'Alamat Trader', width: 40 },
  { key: 'npwp', header: 'NPWP', width: 18 },
  { key: 'nama_upi', header: 'Nama UPI', width: 30 },
  { key: 'no_reg_upi', header: 'No Registrasi UPI', width: 18 },
  { key: 'alamat_upi', header: 'Alamat UPI', width: 40 },
  { key: 'kode_partner', header: 'Kode Partner', width: 14 },
  { key: 'nama_partner', header: 'Nama Partner', width: 30 },
  { key: 'alamat_partner', header: 'Alamat Partner', width: 40 },
  { key: 'tanggal_aju', header: 'Tanggal Aju', width: 14 },
  { key: 'tanggal_smkhp', header: 'Tanggal SMKHP', width: 14 },
  { key: 'tanggal_berangkat', header: 'Tanggal Berangkat', width: 14 },
  { key: 'bulan', header: 'Bulan', width: 10 },
  { key: 'tahun', header: 'Tahun', width: 8 },
  { key: 'konsumsi', header: 'Konsumsi', width: 10 },
  { key: 'tawar_laut', header: 'Tawar/Laut', width: 12 },
  { key: 'ket_bentuk', header: 'Bentuk', width: 20 },
  { key: 'kode_pel_asal', header: 'Kode Pelabuhan Asal', width: 14 },
  { key: 'pel_asal', header: 'Pelabuhan Asal', width: 25 },
  { key: 'kode_pel_muat', header: 'Kode Pelabuhan Muat', width: 14 },
  { key: 'pel_muat', header: 'Pelabuhan Muat', width: 25 },
  { key: 'kode_negara_partner', header: 'Kode Negara Partner', width: 14 },
  { key: 'negara_tujuan', header: 'Negara Tujuan', width: 22 },
  { key: 'kode_pel_bongkar', header: 'Kode Pelabuhan Bongkar', width: 14 },
  { key: 'pel_bongkar', header: 'Pelabuhan Bongkar', width: 25 },
  { key: 'hscode', header: 'HS Code', width: 14 },
  { key: 'kel_ikan', header: 'Kelompok Ikan', width: 25 },
  { key: 'id_ikan', header: 'ID Ikan', width: 14 },
  { key: 'nm_dagang', header: 'Nama Dagang', width: 25 },
  { key: 'nm_latin', header: 'Nama Latin', width: 25 },
  { key: 'netto', header: 'Netto (kg)', width: 14, numFmt: '#,##0.00' },
  { key: 'jumlah', header: 'Jumlah', width: 12, numFmt: '#,##0.00' },
  { key: 'nilai_per_satuan', header: 'Nilai per Satuan', width: 16, numFmt: '#,##0.00' },
  { key: 'satuan', header: 'Satuan', width: 10 },
  { key: 'nilai_rupiah', header: 'Nilai Rupiah', width: 18, numFmt: '#,##0.00' },
  { key: 'kurs_usd', header: 'Kurs USD', width: 12, numFmt: '#,##0.00' },
  { key: 'nilai_usd', header: 'Nilai USD', width: 16, numFmt: '#,##0.00' },
  { key: 'no_hc', header: 'No HC', width: 18 },
  { key: 'cara_angkut', header: 'Cara Angkut', width: 16 },
  { key: 'alat_angkut', header: 'Alat Angkut', width: 18 },
  { key: 'voyage', header: 'Voyage', width: 16 },
  { key: 'sumber_produk', header: 'Sumber Produk', width: 15 },
  { key: 'propinsi_sumber', header: 'Provinsi Sumber', width: 22 },
  { key: 'kota_sumber', header: 'Kota Sumber', width: 22 },
  { key: 'area_tangkap', header: 'Area Tangkap', width: 20 },
  { key: 'nama_pembudidaya', header: 'Nama Pembudidaya', width: 25 },
  { key: 'kapal_pengolah', header: 'Kapal Pengolah', width: 25 },
  { key: 'status', header: 'Status', width: 10 },
];

function toNullableNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDateOnly(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const text = String(value).trim();
  const isoDate = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return isoDate ? isoDate[1] : text;
}

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function normalizeTransaction(row) {
  const normalized = { ...row };
  const rawId = toNullableNumber(normalized.id);
  if (rawId !== null) normalized.id = rawId;

  for (const field of TRANSACTION_NUMERIC_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(normalized, field)) {
      normalized[field] = toNullableNumber(normalized[field]);
    }
  }
  for (const field of TRANSACTION_DATE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(normalized, field)) {
      normalized[field] = toDateOnly(normalized[field]);
    }
  }

  const rupiah = normalized.nilai_rupiah;
  const kurs = normalized.kurs_usd;
  normalized.nilai_usd =
    typeof rupiah === 'number' && typeof kurs === 'number' && kurs > 0
      ? round2(rupiah / kurs)
      : null;

  return normalized;
}

function buildExportFilename() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `laporan-transaksi-ekspor-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.xlsx`
  );
}

class ExportService {
  /** Membulatkan angka ke 2 tempat desimal secara aman. */
  static #round2(value) {
    const num = Number(value) || 0;
    return Math.round(num * 100) / 100;
  }

  /** Mengonversi satuan kilogram menjadi ton (dibulatkan 2 desimal). */
  static #kgToTon(kg) {
    return ExportService.#round2((Number(kg) || 0) / 1000);
  }

  static #analyticsCache = new Map();

  static get analyticsCacheTtlMs() {
    const raw = Number.parseInt(process.env.SMKHP_ANALYTICS_CACHE_TTL_MS ?? '', 10);
    return Number.isFinite(raw) && raw >= 0 ? raw : 90_000;
  }

  static #filtersCacheKey(filters = {}) {
    const entries = Object.entries(filters)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify(entries);
  }

  static async #cachedAnalytics(key, loader) {
    const ttl = ExportService.analyticsCacheTtlMs;
    if (ttl <= 0) return loader();

    const cached = ExportService.#analyticsCache.get(key);
    if (cached && Date.now() - cached.at <= ttl) return cached.value;
    if (cached) ExportService.#analyticsCache.delete(key);

    const value = await loader();
    ExportService.#analyticsCache.set(key, { value, at: Date.now() });

    if (ExportService.#analyticsCache.size > 200) {
      const oldestKey = ExportService.#analyticsCache.keys().next().value;
      ExportService.#analyticsCache.delete(oldestKey);
    }

    return value;
  }

  /**
   * Menggeser tanggal (YYYY-MM-DD) sebanyak `deltaTahun` tahun.
   * Tanggal 29 Februari pada tahun non-kabisat disesuaikan ke hari terakhir bulan.
   *
   * @param {string} dateStr Tanggal format YYYY-MM-DD.
   * @param {number} deltaTahun Jumlah tahun (boleh negatif).
   * @returns {string|null} Tanggal hasil pergeseran, atau null bila format tidak valid.
   */
  static #shiftYear(dateStr, deltaTahun) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr ?? '').trim());
    if (!match) {
      return null;
    }

    const tahun = Number(match[1]) + deltaTahun;
    const bulan = Number(match[2]);
    const hari = Number(match[3]);

    const hariTerakhir = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
    const hariAman = Math.min(hari, hariTerakhir);

    const yyyy = String(tahun).padStart(4, '0');
    const mm = String(bulan).padStart(2, '0');
    const dd = String(hariAman).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  /**
   * Mengambil data KPI periode pembanding (1 tahun sebelumnya) untuk kalkulasi YoY.
   * Basis metrik dokumen memakai `totalDokumenAju` (COUNT DISTINCT nomor_aju).
   *
   * @param {Object} filters Filter aktif (harus memuat startDate & endDate).
   * @returns {Promise<Object>} Row aggregate KPI periode sebelumnya.
   */
  static async #getPreviousPeriodKpi(filters) {
    const { startDate, endDate } = filters;

    const emptyPeriod = {
      totalNilaiRupiah: 0,
      totalNettoKg: 0,
      totalDokumenAju: 0,
      totalTraderAktif: 0,
      totalNegaraTujuan: 0,
    };

    if (!startDate || !endDate) {
      return emptyPeriod;
    }

    const previousStartDate = ExportService.#shiftYear(startDate, -1);
    const previousEndDate = ExportService.#shiftYear(endDate, -1);

    if (!previousStartDate || !previousEndDate) {
      return emptyPeriod;
    }

    const row = await ExportRepository.getKpiSummary({
      ...filters,
      startDate: previousStartDate,
      endDate: previousEndDate,
    });

    return {
      totalNilaiRupiah: Number(row?.totalNilaiRupiah) || 0,
      totalNettoKg: Number(row?.totalNettoKg) || 0,
      totalDokumenAju: Number(row?.totalDokumenAju) || 0,
      totalTraderAktif: Number(row?.totalTraderAktif) || 0,
      totalNegaraTujuan: Number(row?.totalNegaraTujuan) || 0,
    };
  }

  /**
   * Menghitung persentase YoY secara aman (menghindari pembagian nol).
   *
   * Pembanding nol tidak dapat dihitung sebagai rasio, sehingga mengadopsi
   * +100% bila periode aktif sudah berisi data (pertumbuhan dari nol) dan
   * 0% bila keduanya kosong. Hasilnya dibulatkan 2 desimal.
   *
   * @param {number} current Nilai periode aktif.
   * @param {number} previous Nilai periode pembanding.
   * @returns {number} Persentase YoY.
   */
  static #calcYoY(current, previous) {
    if (previous === 0) {
      return current > 0 ? 100 : 0;
    }
    return ExportService.#round2(((current - previous) / previous) * 100);
  }

  /**
   * Ambil KPI Summary dari repository + kalkulasi tambahan (termasuk YoY).
   *
   * Metrik jumlah dokumen memakai basis unik `nomor_aju` (`totalDokumenAju`)
   * agar seragam dengan Dashboard Overview, Breakdown UPT, dan sistem legacy.
   */
  static async getKpiSummary(filters = {}) {
    const key = `kpi-summary:${ExportService.#filtersCacheKey(filters)}`;
    return ExportService.#cachedAnalytics(key, async () => {
      const [data, previous] = await Promise.all([
        ExportRepository.getKpiSummary(filters),
        ExportService.#getPreviousPeriodKpi(filters),
      ]);

      const totalNettoTon = ExportService.#kgToTon(data.totalNettoKg);
      const prevTotalNettoTon = ExportService.#kgToTon(previous.totalNettoKg);

      const currentTotal = Number(data.totalNilaiRupiah) || 0;
      const previousTotal = previous.totalNilaiRupiah;
      const percentage =
        previousTotal > 0
          ? ExportService.#round2(((currentTotal - previousTotal) / previousTotal) * 100)
          : 0;

      const totalDokumenAju = Number(data.totalDokumenAju) || 0;
      const totalTraderAktif = Number(data.totalTraderAktif) || 0;
      const totalNegaraTujuan = Number(data.totalNegaraTujuan) || 0;

      return {
        heroInsight: {
          totalDevisaRupiah: currentTotal,
          totalDevisaUsd: Number(data.totalNilaiUsd) || 0,
          percentage,
        },
        kpiCards: {
          totalNettoKg: Number(data.totalNettoKg) || 0,
          totalNettoTon,
          totalDokumenAju,
          totalSertifikatHc: totalDokumenAju,
          totalUpiAktif: Number(data.totalUpiAktif) || 0,
          totalTraderAktif,
          totalNegaraTujuan,
          yoy: {
            tonase: ExportService.#calcYoY(totalNettoTon, prevTotalNettoTon),
            dokumenHc: ExportService.#calcYoY(totalDokumenAju, previous.totalDokumenAju),
            eksportirAktif: ExportService.#calcYoY(totalTraderAktif, previous.totalTraderAktif),
            negaraTujuan: ExportService.#calcYoY(totalNegaraTujuan, previous.totalNegaraTujuan),
          },
        },
      };
    });
  }

  /**
   * Ambil daftar DISTINCT nama UPT dari tabel transaksi.
   */
  static async getUpts(filters = {}) {
    const rows = await ExportRepository.getUpts(filters);
    return rows.map((row) => ({ nama_upt: row.nama_upt }));
  }

  /**
   * Rekap kontribusi tiap UPT, lengkap dengan nama dari master `hc.tb_r_upt`.
   */
  static async getUptBreakdown(filters = {}) {
    const rows = await ExportRepository.getUptBreakdown(filters);
    const labels = await UptMasterService.getLabelMap();

    return rows.map((row) => ({
      ...row,
      [TRANSACTION_UPT_NAME_COLUMN]:
        labels.get(row[TRANSACTION_UPT_CODE_COLUMN]) ?? row[TRANSACTION_UPT_NAME_COLUMN] ?? null,
      totalNettoTon: ExportService.#kgToTon(row.totalNettoKg),
    }));
  }

  /**
   * Ambil tren bulanan/harian + konversi ke tonase.
   *
   * Setiap item membawa penanda `granularity` agar frontend dapat menyesuaikan
   * judul, label sumbu X, dan tooltip tanpa mengubah struktur array respons.
   */
  static async getMonthlyTrends(filters = {}) {
    const key = `monthly-trends:${ExportService.#filtersCacheKey(filters)}`;
    return ExportService.#cachedAnalytics(key, async () => {
      const granularity = ExportRepository.resolveTrendGranularity(filters);
      const rawData = await ExportRepository.getMonthlyTrends(filters);

      return rawData.map((row) => {
        const totalNettoKg = Number(row.totalNettoKg) || 0;
        const totalNilaiRupiah = Number(row.totalNilaiRupiah) || 0;
        const totalDokumenHc = Number(row.totalDokumenHc) || 0;

        if (granularity === 'daily') {
          const tanggal = toDateOnly(row.tanggal) ?? '';
          const [tahun = '', bulan = ''] = tanggal.split('-');

          return {
            granularity,
            tanggal,
            tahun,
            bulan: bulan ? String(Number(bulan)) : String(row.bulan ?? ''),
            totalNettoKg,
            totalNettoTon: ExportService.#kgToTon(totalNettoKg),
            totalNilaiRupiah,
            totalDokumenHc,
          };
        }

        return {
          granularity,
          tahun: String(row.tahun ?? ''),
          bulan: String(row.bulan ?? ''),
          totalNettoKg,
          totalNettoTon: ExportService.#kgToTon(totalNettoKg),
          totalNilaiRupiah,
          totalDokumenHc,
        };
      });
    });
  }

  /**
   * Ambil top negara tujuan + hitung pangsa pasar.
   */
  static async getTopDestinations(filters = {}, limit = 5) {
    const key = `top-destinations:${Number(limit) || 5}:${ExportService.#filtersCacheKey(filters)}`;
    return ExportService.#cachedAnalytics(key, async () => {
      const rawData = await ExportRepository.getTopDestinations(filters, limit);

      const totalDevisaTop = rawData.reduce(
        (sum, row) => sum + (Number(row.totalNilaiRupiah) || 0),
        0
      );

      return rawData.map((row) => {
        const nilaiRupiah = Number(row.totalNilaiRupiah) || 0;
        const share =
          totalDevisaTop > 0
            ? ExportService.#round2((nilaiRupiah / totalDevisaTop) * 100)
            : 0;

        return {
          kode_negara_partner: row.kode_negara_partner,
          negara_tujuan: row.negara_tujuan,
          totalNilaiRupiah: nilaiRupiah,
          totalNettoKg: Number(row.totalNettoKg) || 0,
          sharePersentase: share,
        };
      });
    });
  }

  /**
   * Top komoditas + top trader berdasarkan nilai ekspor Rupiah.
   *
   * Komoditas di-bucket lebih dulu dengan `groupProduct` agar variasi ejaan
   * `kel_ikan` (mis. "Udang Vaname" dan "Udang Windu") tampil sebagai satu
   * label yang sama dengan tab matriks. Pangsa pasar dihitung terhadap total
   * nilai top-N yang dikembalikan, konsisten dengan `getTopDestinations`.
   * Pembagian selalu dijaga agar total 0 menghasilkan share 0, bukan NaN.
   *
   * @param {Object} filters Filter aktif (tanggal, UPT, negara tujuan).
   * @param {number} limit Jumlah entitas teratas untuk masing-masing daftar.
   * @returns {Promise<Object>} `{ periode, topKomoditas, topTrader }`.
   */
  static async getTopCommoditiesTraders(filters = {}, limit = 5) {
    const safeLimit = Math.min(20, Math.max(1, Number(limit) || 5));
    const key = `top-commodities-traders:${safeLimit}:${ExportService.#filtersCacheKey(filters)}`;

    return ExportService.#cachedAnalytics(key, async () => {
      const [commodityRows, traderRows] = await Promise.all([
        ExportRepository.getTopCommodities(filters),
        ExportRepository.getTopTraders(filters, safeLimit),
      ]);

      const commodityBuckets = new Map();

      for (const row of commodityRows) {
        const nama = groupProduct(row.kel_ikan);
        if (!nama) continue;

        const current = commodityBuckets.get(nama) ?? {
          nama,
          totalNettoKg: 0,
          totalNilaiRupiah: 0,
        };
        current.totalNettoKg += Number(row.totalNettoKg) || 0;
        current.totalNilaiRupiah += Number(row.totalNilaiRupiah) || 0;
        commodityBuckets.set(nama, current);
      }

      const rankedCommodities = Array.from(commodityBuckets.values())
        .sort((a, b) => b.totalNilaiRupiah - a.totalNilaiRupiah || a.nama.localeCompare(b.nama))
        .slice(0, safeLimit);

      const totalNilaiKomoditas = rankedCommodities.reduce(
        (sum, item) => sum + item.totalNilaiRupiah,
        0
      );

      const topKomoditas = rankedCommodities.map((item) => ({
        nama: item.nama,
        totalNilaiRupiah: item.totalNilaiRupiah,
        totalNettoKg: item.totalNettoKg,
        totalNettoTon: ExportService.#kgToTon(item.totalNettoKg),
        sharePersentase:
          totalNilaiKomoditas > 0
            ? ExportService.#round2((item.totalNilaiRupiah / totalNilaiKomoditas) * 100)
            : 0,
      }));

      const rankedTraders = traderRows.map((row) => ({
        kode_trader: String(row.kode_trader ?? ''),
        nama_trader: String(row.nama_trader ?? ''),
        totalNilaiRupiah: Number(row.totalNilaiRupiah) || 0,
        totalNettoKg: Number(row.totalNettoKg) || 0,
        totalNettoTon: ExportService.#kgToTon(row.totalNettoKg),
        totalDokumenAju: Number(row.totalDokumenAju) || 0,
      }));

      const totalNilaiTrader = rankedTraders.reduce(
        (sum, item) => sum + item.totalNilaiRupiah,
        0
      );

      const topTrader = rankedTraders.map((item) => ({
        ...item,
        sharePersentase:
          totalNilaiTrader > 0
            ? ExportService.#round2((item.totalNilaiRupiah / totalNilaiTrader) * 100)
            : 0,
      }));

      return {
        periode: {
          startDate: filters.startDate ?? null,
          endDate: filters.endDate ?? null,
        },
        topKomoditas,
        topTrader,
      };
    });
  }

  /**
   * Ambil analisis komoditas (siap untuk chart).
   */
  static async getCommodityAnalytics(filters = {}) {
    const data = await ExportRepository.getCommodityAnalytics(filters);

    const mapKategori = (rows, keyField) =>
      Array.isArray(rows)
        ? rows.map((r) => ({
            kategori: r[keyField],
            totalNettoKg: Number(r.totalNettoKg) || 0,
            totalNettoTon: ExportService.#kgToTon(r.totalNettoKg),
          }))
        : [];

    return {
      rasioTawarLaut: mapKategori(data.rasioTawarLaut, 'tawar_laut'),
      rasioKonsumsi: mapKategori(data.rasioKonsumsi, 'konsumsi'),
      topKomoditas: Array.isArray(data.topKomoditas)
        ? data.topKomoditas.map((r) => ({
            kel_ikan: r.kel_ikan,
            totalNettoKg: Number(r.totalNettoKg) || 0,
            totalNettoTon: ExportService.#kgToTon(r.totalNettoKg),
            totalNilaiRupiah: Number(r.totalNilaiRupiah) || 0,
          }))
        : [],
    };
  }

  /**
   * Ambil daftar transaksi ringkas dengan paginasi.
   */
  static async getTransactions(filters, pagination = {}) {
    const page = Math.max(1, Number(pagination.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(pagination.limit) || 10));
    const search = pagination.search ?? '';

    const result = await ExportRepository.getTransactions(filters, {
      page,
      limit,
      search,
    });

    const totalRecords = Number(result.meta?.total || 0);
    const rows = Array.isArray(result.data) ? result.data : [];
    const data = (await UptMasterService.applyToRows(rows)).map(normalizeTransaction);

    return {
      data,
      meta: {
        total: totalRecords,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(totalRecords / limit)),
      },
    };
  }

  /**
   * Ambil detail satu transaksi berdasarkan ID dalam scope filter aktif.
   * ID yang valid tetapi di luar scope diperlakukan sama seperti tidak ada (404)
   * agar tidak membocorkan keberadaan data unit lain.
   */
  static async getTransactionDetail(id, filters = {}) {
    const row = await ExportRepository.getTransactionById(id, filters);
    if (!row) {
      throw new AppError('Transaksi ekspor tidak ditemukan', 404);
    }

    const [enriched] = await UptMasterService.applyToRows([row]);
    return normalizeTransaction(enriched);
  }

  /**
   * Buat stream Excel transaksi ekspor.
   *
   * Batch pertama diambil sebelum stream dikembalikan supaya kegagalan query
   * awal masih dapat dikirim sebagai respons JSON error sebelum header file
   * ditulis. Batch berikutnya diambil keyset per `id` dan ditulis sebagai
   * streaming workbook agar tidak memuat seluruh dataset ke memori.
   */
  static async createTransactionsExportStream(filters = {}, { search = '' } = {}) {
    const firstBatch = await ExportRepository.getTransactionsForExport(filters, {
      afterId: 0,
      limit: EXPORT_BATCH_SIZE,
      search,
    });

    const output = new PassThrough();
    // Listener internal mencegah unhandled 'error'; controller tetap memasang
    // listener sendiri untuk memutus respons bila stream gagal di tengah jalan.
    output.on('error', () => {});

    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: output,
      useStyles: true,
      useSharedStrings: false,
    });
    const worksheet = workbook.addWorksheet('Transaksi Ekspor', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    worksheet.columns = EXCEL_COLUMNS.map(({ key, header, width, numFmt }) => ({
      key,
      header,
      width,
      ...(numFmt ? { style: { numFmt } } : {}),
    }));

    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F3D68' },
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.height = 24;
    headerRow.commit();

    const writeBatch = async (rows) => {
      const enrichedRows = await UptMasterService.applyToRows(rows);
      for (const enriched of enrichedRows) {
        const normalized = normalizeTransaction(enriched);
        const values = {};
        for (const column of EXCEL_COLUMNS) {
          values[column.key] = normalized[column.key] ?? '';
        }
        worksheet.addRow(values).commit();
      }
    };

    void (async () => {
      try {
        let batch = firstBatch;
        let lastId = 0;

        while (batch.length > 0) {
          if (output.destroyed) return;
          await writeBatch(batch);

          const lastRow = batch[batch.length - 1];
          lastId = Number(lastRow?.id);
          if (!Number.isFinite(lastId)) break;
          if (batch.length < EXPORT_BATCH_SIZE) break;

          batch = await ExportRepository.getTransactionsForExport(filters, {
            afterId: lastId,
            limit: EXPORT_BATCH_SIZE,
            search,
          });
        }

        if (!output.destroyed) {
          await workbook.commit();
        }
      } catch (error) {
        if (!output.destroyed) {
          output.destroy(error instanceof Error ? error : new Error(String(error)));
        }
      }
    })();

    return {
      stream: output,
      filename: buildExportFilename(),
    };
  }
}

export default ExportService;