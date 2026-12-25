import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const capturedQueries = [];

globalThis.trendQuery = async (sql, options) => {
  capturedQueries.push({ sql: sql.replace(/`/g, ''), options });
  if (sql.includes("DATE_FORMAT(tanggal_smkhp, '%Y-%m-%d')")) {
    return [
      { tanggal: '2026-11-01', totalNettoKg: '1500', totalNilaiRupiah: '3000000', totalDokumenHc: '2' },
      { tanggal: '2026-11-02', totalNettoKg: '2500', totalNilaiRupiah: '5000000', totalDokumenHc: '3' },
    ];
  }
  return [
    { tahun: '2025', bulan: '12', totalNettoKg: '1000', totalNilaiRupiah: '2000000', totalDokumenHc: '1' },
    { tahun: '2026', bulan: '1', totalNettoKg: '2000', totalNilaiRupiah: '4000000', totalDokumenHc: '2' },
  ];
};

registerHooks({
  load(url, context, nextLoad) {
    if (url.includes('/node_modules/dotenv/')) {
      return { format: 'module', shortCircuit: true, source: 'export default { config() {} };' };
    }
    if (url.endsWith('/src/config/database.js')) {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          import { Sequelize } from 'sequelize';
          const make = () => {
            const s = new Sequelize({ dialect: 'mysql', logging: false });
            s.query = globalThis.trendQuery;
            return s;
          };
          export const dbReport=make(), dbMaster=make(), dbReportSkp=make(), dbHaccp=make(),
            dbPrimer=make(), dbKapal=make(), dbMutu=make(), dbReportSpdi=make();
        `,
      };
    }
    return nextLoad(url, context);
  },
});

const ExportRepository = (await import('../src/repositories/smkhpRepository.js')).default;
const ExportService = (await import('../src/services/smkhpService.js')).default;

assert.equal(
  ExportRepository.resolveTrendGranularity({ startDate: '2026-11-01', endDate: '2026-11-30' }),
  'daily'
);
assert.equal(
  ExportRepository.resolveTrendGranularity({ startDate: '2026-11-01', endDate: '2026-12-01' }),
  'monthly'
);
assert.equal(
  ExportRepository.resolveTrendGranularity({ startDate: '2025-11-01', endDate: '2026-11-30' }),
  'monthly'
);
assert.equal(ExportRepository.resolveTrendGranularity({ startDate: '2026-11-01' }), 'monthly');

const daily = await ExportService.getMonthlyTrends({
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  kd_upt: '47.0',
});
assert.equal(capturedQueries.length, 1);
assert.match(capturedQueries[0].sql, /DATE_FORMAT\(tanggal_smkhp, '%Y-%m-%d'\)/);
assert.match(capturedQueries[0].sql, /GROUP BY DATE_FORMAT\(tanggal_smkhp, '%Y-%m-%d'\)/);
assert.match(capturedQueries[0].sql, /ORDER BY DATE_FORMAT\(tanggal_smkhp, '%Y-%m-%d'\) ASC/);
assert.ok(Object.values(capturedQueries[0].options.replacements).includes('47.0'));
assert.deepEqual(daily, [
  {
    granularity: 'daily',
    tanggal: '2026-11-01',
    tahun: '2026',
    bulan: '11',
    totalNettoKg: 1500,
    totalNettoTon: 1.5,
    totalNilaiRupiah: 3000000,
    totalDokumenHc: 2,
  },
  {
    granularity: 'daily',
    tanggal: '2026-11-02',
    tahun: '2026',
    bulan: '11',
    totalNettoKg: 2500,
    totalNettoTon: 2.5,
    totalNilaiRupiah: 5000000,
    totalDokumenHc: 3,
  },
]);

const monthly = await ExportService.getMonthlyTrends({
  startDate: '2025-12-01',
  endDate: '2026-01-31',
});
assert.equal(capturedQueries.length, 2);
assert.match(capturedQueries[1].sql, /GROUP BY tahun, bulan/);
assert.match(capturedQueries[1].sql, /ORDER BY MIN\(tanggal_smkhp\) ASC/);
assert.deepEqual(monthly, [
  {
    granularity: 'monthly',
    tahun: '2025',
    bulan: '12',
    totalNettoKg: 1000,
    totalNettoTon: 1,
    totalNilaiRupiah: 2000000,
    totalDokumenHc: 1,
  },
  {
    granularity: 'monthly',
    tahun: '2026',
    bulan: '1',
    totalNettoKg: 2000,
    totalNettoTon: 2,
    totalNilaiRupiah: 4000000,
    totalDokumenHc: 2,
  },
]);

console.log('PASS: granularitas tren harian/bulanan, GROUP BY, dan pemetaan respons.');
