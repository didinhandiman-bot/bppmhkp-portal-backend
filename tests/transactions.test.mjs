import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import jwt from 'jsonwebtoken';

registerHooks({
  load(url, context, nextLoad) {
    if (url.includes('/node_modules/dotenv/')) {
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export default { config() {} };',
      };
    }
    return nextLoad(url, context);
  },
});

process.env.JWT_SECRET = 'test-only-transactions-secret';
process.env.TRANSACTIONS_COUNT_CACHE_TTL_MS = '0';

const { ReportEksport } = await import('../src/models/index.js');
const ExportRepository = (await import('../src/repositories/smkhpRepository.js')).default;
const UptMasterService = (await import('../src/services/uptMasterService.js')).default;
const app = (await import('../src/app.js')).default;
const ExcelJS = (await import('exceljs')).default;

// Primary key aktual tabel memiliki kolom `id` auto-increment, bukan composite.
assert.equal(ReportEksport.primaryKeyAttribute, 'id');
assert.equal(ReportEksport.rawAttributes.id.primaryKey, true);
assert.equal(ReportEksport.rawAttributes.id.autoIncrement, true);
assert.equal(ReportEksport.rawAttributes.nomor_aju.primaryKey, undefined);
assert.equal(ReportEksport.rawAttributes.id_ikan.primaryKey, undefined);

UptMasterService.getLabelMap = async () => new Map([['15.0', 'Jakarta']]);

let capturedList = null;
let capturedDetail = null;
let capturedExport = null;

const baseSummaryRow = {
  id: 7,
  nomor_aju: 'AJU-001',
  no_hc: 'HC-001',
  tanggal_smkhp: '2026-07-01',
  nama_trader: 'Trader Contoh',
  nama_upi: 'UPI Contoh',
  kel_ikan: 'Udang',
  nm_dagang: 'Udang Vaname',
  negara_tujuan: 'Jepang',
  netto: '1234.5',
  nilai_rupiah: '15000',
  kurs_usd: '15000',
  kode_upt: '01.00',
  nama_upt: 'Nama Lama',
};

ExportRepository.getTransactions = async (filters, pagination) => {
  capturedList = { filters, pagination };
  return {
    data: [baseSummaryRow],
    meta: { total: 1, page: pagination.page, limit: pagination.limit },
  };
};

ExportRepository.getTransactionById = async (id, filters) => {
  capturedDetail = { id, filters };
  if (id !== 55) return null;
  return {
    ...baseSummaryRow,
    id: 55,
    tanggal_smkhp: new Date(2026, 6, 2),
    tanggal_berangkat: '2026-07-03 00:00:00',
    alamat_trader: 'Jl. Contoh',
    nilai_per_satuan: '12.346',
    status: 'A',
  };
};

ExportRepository.getTransactionsForExport = async (filters, options) => {
  capturedExport = { filters, options };
  if (options.afterId > 0) return [];
  return [
    {
      ...baseSummaryRow,
      id: 55,
      tanggal_berangkat: '2026-07-03 00:00:00',
      alamat_trader: 'Jl. Contoh',
      nilai_per_satuan: '12.346',
      status: 'A',
      hscode: '030617',
    },
  ];
};

const limited = { roleId: 2, isNationalAccess: false, kdUnit: '15.0' };
const token = jwt.sign(limited, process.env.JWT_SECRET);
const authHeaders = { Authorization: `Bearer ${token}` };

const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}/api/v1/pascapanen/smkhp`;

try {
  for (const path of ['/transactions', '/transactions/export', '/transactions/55']) {
    assert.equal((await fetch(base + path)).status, 401);
    assert.equal((await fetch(base + path, { headers: { Authorization: 'Bearer invalid' } })).status, 403);
  }

  const listResponse = await fetch(
    base + '/transactions?page=2&limit=25&kd_upt=47.0&search=udang',
    { headers: authHeaders }
  );
  assert.equal(listResponse.status, 200);
  const listBody = await listResponse.json();
  assert.equal(capturedList.filters.kd_upt, '15.0');
  assert.equal(capturedList.pagination.page, 2);
  assert.equal(capturedList.pagination.limit, 25);
  assert.equal(capturedList.pagination.search, 'udang');
  assert.deepEqual(listBody.meta, { total: 1, page: 2, limit: 25, totalPages: 1 });
  assert.equal(listBody.data[0].kode_upt, '15.0');
  assert.equal(listBody.data[0].nama_upt, 'Jakarta');
  assert.equal(listBody.data[0].netto, 1234.5);
  assert.equal(listBody.data[0].nilai_rupiah, 15000);
  assert.equal(listBody.data[0].nilai_usd, 1);

  const detailResponse = await fetch(base + '/transactions/55?kd_upt=47.0', {
    headers: authHeaders,
  });
  assert.equal(detailResponse.status, 200);
  const detailBody = await detailResponse.json();
  assert.equal(capturedDetail.id, 55);
  assert.equal(capturedDetail.filters.kd_upt, '15.0');
  assert.equal(detailBody.data.id, 55);
  assert.equal(detailBody.data.tanggal_smkhp, '2026-07-02');
  assert.equal(detailBody.data.tanggal_berangkat, '2026-07-03');
  assert.equal(detailBody.data.nilai_per_satuan, 12.346);
  assert.equal(detailBody.data.nilai_usd, 1);
  assert.equal(detailBody.data.alamat_trader, 'Jl. Contoh');
  assert.equal(detailBody.data.kode_upt, '15.0');
  assert.equal(detailBody.data.nama_upt, 'Jakarta');

  assert.equal(
    (await fetch(base + '/transactions/999', { headers: authHeaders })).status,
    404
  );
  assert.equal(
    (await fetch(base + '/transactions/abc', { headers: authHeaders })).status,
    400
  );

  const exportResponse = await fetch(
    base + '/transactions/export?kd_upt=47.0&search=udang',
    { headers: authHeaders }
  );
  assert.equal(exportResponse.status, 200);
  assert.match(
    exportResponse.headers.get('content-type') ?? '',
    /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/
  );
  assert.match(exportResponse.headers.get('content-disposition') ?? '', /attachment; filename=".*\.xlsx"/);
  assert.equal(capturedExport.filters.kd_upt, '15.0');
  assert.equal(capturedExport.options.search, 'udang');
  assert.equal(capturedExport.options.afterId, 0);

  const buffer = Buffer.from(await exportResponse.arrayBuffer());
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet('Transaksi Ekspor');
  assert.ok(sheet);
  assert.equal(sheet.getRow(1).getCell(1).value, 'ID');
  assert.equal(sheet.getRow(1).getCell(2).value, 'Nomor Aju');
  const row = sheet.getRow(2);
  assert.equal(row.getCell(1).value, 55);
  assert.equal(row.getCell(2).value, 'AJU-001');
  assert.equal(row.getCell(3).value, '15.0');
  assert.equal(row.getCell(4).value, 'Jakarta');
  assert.equal(row.getCell(16).value, '2026-07-01');
  const nilaiUsdHeaderIndex = sheet.getRow(1).values.indexOf('Nilai USD');
  assert.ok(nilaiUsdHeaderIndex > 0);
  assert.equal(row.getCell(nilaiUsdHeaderIndex).value, 1);
} finally {
  await new Promise((resolve) => server.close(resolve));
}

console.log('PASS: transaksi list/detail/export, scope UPT, PK id, streaming Excel.');
