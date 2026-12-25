import { scopedUptQuery } from '../utils/uptScope.js';
import { AppError } from '../errors/appError.js';
import ExportService from '../services/smkhpService.js';
import ExportMatrixService from '../services/smkhpMatrixService.js';
import { sendResponse } from '../utils/apiResponse.js';

class ExportController {

  /**
   * Menyusun objek filter dari query string.
   *
   * - `startDate` & `endDate`: rentang tanggal berangkat (YYYY-MM-DD).
   * - `kd_upt`: kode UPT (opsional). Nilai `01.00` dinormalkan menjadi
   *   `15.0`; filter `15.0` sekaligus menjangkau baris `01.00`/`01.0`.
   * - `upt`: nama UPT (opsional, kompatibilitas frontend lama). Diabaikan
   *   bila `kd_upt` sudah diberikan.
   * - `negara_tujuan`: nama negara tujuan (opsional).
   */
  static #buildFilters(req) {
    const query = scopedUptQuery(req.user, req.query);
    const kdUpt = query.kd_upt ?? query.kode_upt ?? query.upt_kode;

    return {
      startDate: query.startDate || undefined,
      endDate: query.endDate || undefined,
      kd_upt: kdUpt || undefined,
      upt: kdUpt ? undefined : query.upt || undefined,
      negara_tujuan: query.negara_tujuan || undefined,
    };
  }

  /**
   * GET KPI Summary
   */
  static async getKpiSummary(req, res, next) {
    try {
      const data = await ExportService.getKpiSummary(ExportController.#buildFilters(req));

      return sendResponse(res, 200, 'KPI summary berhasil diambil.', data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET Monthly Trends
   */
  static async getMonthlyTrends(req, res, next) {
    try {
      const data = await ExportService.getMonthlyTrends(ExportController.#buildFilters(req));

      return sendResponse(res, 200, 'Tren bulanan berhasil diambil.', data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET Top Destinations
   */
  static async getTopDestinations(req, res, next) {
    try {
      const query = scopedUptQuery(req.user, req.query);
      const limit = parseInt(query.limit, 10) || 5;

      const data = await ExportService.getTopDestinations(
        ExportController.#buildFilters(req),
        limit,
      );

      return sendResponse(res, 200, 'Negara tujuan ekspor terbesar berhasil diambil.', data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET Top Commodities & Traders
   */
  static async getTopCommoditiesTraders(req, res, next) {
    try {
      const query = scopedUptQuery(req.user, req.query);
      const limit = Math.min(20, Math.max(1, parseInt(query.limit, 10) || 5));

      const data = await ExportService.getTopCommoditiesTraders(
        ExportController.#buildFilters(req),
        limit,
      );

      return sendResponse(res, 200, 'Top komoditas dan trader berhasil diambil.', data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET Commodity Analytics
   */
  static async getCommodityAnalytics(req, res, next) {
    try {
      const data = await ExportService.getCommodityAnalytics(ExportController.#buildFilters(req));

      return sendResponse(res, 200, 'Analisis komoditas berhasil diambil.', data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET UPT list (legacy, dari tabel transaksi)
   */
  static async getUpts(req, res, next) {
    try {
      const data = await ExportService.getUpts(ExportController.#buildFilters(req));

      return sendResponse(res, 200, 'Daftar UPT berhasil diambil.', data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET Rekap kontribusi per UPT
   */
  static async getUptBreakdown(req, res, next) {
    try {
      const data = await ExportService.getUptBreakdown(ExportController.#buildFilters(req));

      return sendResponse(res, 200, 'Rekap kontribusi per UPT berhasil diambil.', data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Menyusun filter untuk endpoint matriks ekspor.
   *
   * Menambah `tahun`/`bulan` pada filter umum (`#buildFilters`). Bila
   * `startDate`/`endDate` tidak diberikan, rentang diselesaikan oleh
   * `ExportMatrixService.resolvePeriod` (prioritas tahun/bulan, lalu default
   * YTD berjalan). `negara_tujuan` tetap dipakai sebagai filter mentah ketika
   * hanya menelusuri satu negara.
   */
  static #buildMatrixFilters(req) {
    const query = scopedUptQuery(req.user, req.query);
    return {
      ...ExportController.#buildFilters(req),
      tahun: query.tahun || undefined,
      bulan: query.bulan || undefined,
    };
  }

  /**
   * GET Tampilan 1 Matriks: Produk Utama di Negara Tujuan
   */
  static async getTopProductsByDestination(req, res, next) {
    try {
      const query = scopedUptQuery(req.user, req.query);
      const data = await ExportMatrixService.getMatrixTopProductsByDestination(
        ExportController.#buildMatrixFilters(req),
        { productsLimit: parseInt(query.products, 10) || undefined }
      );

      return sendResponse(res, 200, 'Matriks produk utama per negara tujuan berhasil diambil.', {
        destinations: data.destinations,
        periode: data.periode,
        previousPeriode: data.previousPeriode,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET Tampilan 2 Matriks: Pasar Utama per Produk
   */
  static async getTopDestinationsByProduct(req, res, next) {
    try {
      const query = scopedUptQuery(req.user, req.query);
      const data = await ExportMatrixService.getMatrixTopDestinationsByProduct(
        ExportController.#buildMatrixFilters(req),
        {
          productsLimit: parseInt(query.products, 10) || undefined,
          destinationsLimit: parseInt(query.destinations, 10) || undefined,
        }
      );

      return sendResponse(res, 200, 'Matriks pasar utama per produk berhasil diambil.', {
        products: data.products,
        periode: data.periode,
        previousPeriode: data.previousPeriode,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET Transactions (paginated + searchable)
   */
  static async getTransactions(req, res, next) {
    try {
      const query = scopedUptQuery(req.user, req.query);
      const pagination = {
        page: Math.max(1, parseInt(query.page, 10) || 1),
        limit: Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10)),
        search: query.search || '',
      };

      const result = await ExportService.getTransactions(
        ExportController.#buildFilters(req),
        pagination,
      );

      return sendResponse(res, 200, 'Daftar transaksi berhasil diambil.', result.data, result.meta);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /transactions/export — unduh transaksi sesuai filter sebagai `.xlsx`.
   */
  static async exportTransactions(req, res, next) {
    try {
      const query = scopedUptQuery(req.user, req.query);
      const search = typeof query.search === 'string' ? query.search.trim() : '';

      const { stream, filename } = await ExportService.createTransactionsExportStream(
        ExportController.#buildFilters(req),
        { search }
      );

      res.status(200);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');

      res.on('close', () => {
        if (!stream.destroyed) stream.destroy();
      });
      stream.on('error', (error) => {
        if (!res.headersSent) {
          next(error);
          return;
        }
        if (!res.writableEnded) res.destroy(error);
      });

      stream.pipe(res);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /transactions/:id — detail lengkap satu transaksi dalam scope UPT.
   */
  static async getTransactionDetail(req, res, next) {
    try {
      const rawId = String(req.params.id ?? '').trim();
      if (!/^[1-9]\d*$/.test(rawId)) {
        throw new AppError('ID transaksi tidak valid', 400);
      }

      const id = Number(rawId);
      if (!Number.isSafeInteger(id)) {
        throw new AppError('ID transaksi tidak valid', 400);
      }

      const data = await ExportService.getTransactionDetail(
        id,
        ExportController.#buildFilters(req)
      );

      return sendResponse(res, 200, 'Detail transaksi berhasil diambil.', data);
    } catch (error) {
      next(error);
    }
  }
}

export default ExportController;
