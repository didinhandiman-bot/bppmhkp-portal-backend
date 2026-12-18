import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
globalThis.dashboardQueries=[];
globalThis.dashboardQuery = async (rawSql, options) => {
 // Query kini dihasilkan Sequelize yang mengutip identifier dengan backtick
 // (`month`, `unitKey`, ...). Simpan SQL ternormalisasi agar assertion
 // berfokus pada bentuk query, bukan gaya quoting dialect; SQL mentah tetap
 // tersimpan di `rawSql` agar tidak ada informasi yang hilang.
 const sql = rawSql.replace(/`/g, '');
 globalThis.dashboardQueries.push({sql,rawSql,options});
 if(sql.includes('hc.tb_kota')) return [{KODE_KOTA:'3101',KODE_UPT:'15.0'},{KODE_KOTA:'3102',KODE_UPT:'47.0'}];
 if(sql.includes('DATE_FORMAT')) return [{month:'2025-01',total:'2'},{month:'2026-01',total:'3'}];
 if(sql.includes('AS unitKey, COUNT')) return [{unitKey:sql.includes('kd_daerah')?'3101':'15.0',total:'5'}];
 if(sql.includes('AS recordId')) return [{recordId:'issued-1',applicant:' Perusahaan A ',unitKey:sql.includes('kd_daerah')?'3101':'skp',date:'2026-01-15'}];
 if(sql.includes(' AS c ')) return [{c:'1'}];
 if(sql.includes('totalFrekuensi')) return [{totalFrekuensi:'5',totalPengajuan:'4',totalVolumeKg:'100',totalNilaiRupiah:'200'}];
 return [{total:'5',berlaku:'3'}];
};
registerHooks({load(url,c,next){
 if(url.includes('/node_modules/dotenv/'))return {format:'module',shortCircuit:true,source:'export default {config(){}};'};
 // Lapisan data kini berjalan lewat Model Sequelize (Model-First Standard),
 // jadi mock DB-nya adalah instance Sequelize NYATA tanpa koneksi: `define`
 // dan generator SQL Sequelize tetap bekerja sungguhan, hanya `query` yang
 // dialihkan ke fungsi tangkap di atas. Mock `src/models/index.js` dihapus
 // agar definisi model produksi yang dimuat — itulah yang sedang diuji.
 if(url.endsWith('/src/config/database.js'))return {format:'module',shortCircuit:true,source:`
   import { Sequelize } from 'sequelize';
   const make = () => { const s = new Sequelize({ dialect: 'mysql', logging: false }); s.query = globalThis.dashboardQuery; return s; };
   export const dbReport=make(), dbMaster=make(), dbReportSkp=make(), dbHaccp=make(), dbPrimer=make(), dbKapal=make(), dbMutu=make(), dbReportSpdi=make();
 `};
 return next(url,c);
}});
const UptMasterService=(await import('../src/services/uptMasterService.js')).default;
UptMasterService.getEntries=async()=>[{kdUnit:'15.0',label:'Jakarta',raw:{KD_PROP:'31'}}];
const DashboardService=(await import('../src/services/dashboardOverviewService.js')).default;
const PrimerRepository=(await import('../src/repositories/primerRepository.js')).default;
await assert.rejects(PrimerRepository.getAggregatedSummary({uptId:'15.0'}),/Scope kota wajib/);
const data=await DashboardService.getOverviewMetrics({uptId:'15.0',startDate:'2025-01-01',endDate:'2026-12-31'});
assert.deepEqual(data.monthlyTrends,[{month:'2025-01',ekspor:2,pascaPanen:8,primer:2},{month:'2026-01',ekspor:3,pascaPanen:12,primer:3}]);
// SKP kini punya kolom kode_upt sehingga distribusinya ikut menambah 5 pada pascaPanen.
assert.deepEqual(data.uptDistribution,[{namaUpt:'Jakarta',ekspor:5,pascaPanen:20,primer:5,grandTotal:30}]);
assert.equal(data.recentActivities.length,5); // SMKHP feed dua pilar dideduplikasi; SPDI feed terpisah.
assert.equal(new Set(data.recentActivities.map(x=>x.id)).size,5);
assert.equal(data.summaryKpi.primer.totalSertifikat,5);
assert.equal(data.summaryKpi.pascaPanen.spdi,5);
assert.equal(data.summaryKpi.pascaPanen.totalSertifikatTerbit,20);
assert.equal(data.summaryKpi.totalSertifikasiNasional,25);
assert.equal(data.scope.kapalIncluded,false);
assert.ok(!globalThis.dashboardQueries.some(q=>q.sql.includes('tb_cbib_kapal')));
for(const q of globalThis.dashboardQueries){
 if(q.sql.includes('tr_laporan_primer_export')){assert.match(q.sql,/LEFT\(kd_daerah, 4\) IN/);assert.equal(q.options.replacements.primerCity0,'3101');}
 const isSkp = q.sql.includes('tb_skp_paska');
 if(isSkp){
  assert.match(q.sql,/kode_upt IN/);
  const values=Object.values(q.options.replacements);
  assert.ok(values.includes('15.0'));
  assert.ok(values.includes('01.00'));
  assert.ok(values.includes('15'));
  assert.ok(values.includes('01'));
  assert.ok(!values.includes('47.0'));
 }
 const isSkpActivities = isSkp && q.sql.includes('nomor_skp AS recordId');
 const isSkpDistribution = isSkp && q.sql.includes('kode_upt AS unitKey') && q.sql.includes('GROUP BY kode_upt');
 const isSkpSummary = isSkp && q.sql.includes('COUNT(*) AS total') && q.sql.includes('berlaku');
 if(isSkpActivities){assert.match(q.sql,/nomor_skp AS recordId/);assert.match(q.sql,/kode_upt AS unitKey/);}
 if(isSkpDistribution){assert.match(q.sql,/kode_upt AS unitKey/);assert.match(q.sql,/COUNT\(\*\) AS total/);}
 if(isSkpSummary){assert.match(q.sql,/berlaku/);}
 if(q.sql.includes('vw07_sertifikasi')){assert.match(q.sql,/kd_unit = :upt/);assert.match(q.sql,/\bOR\b/);assert.equal(q.options.replacements.upt,'15.0');}
 assert.ok(!q.sql.includes("'15.0'"));
}
globalThis.dashboardQueries.length=0;
const national=await DashboardService.getOverviewMetrics({startDate:'2026-01-01'});
assert.equal(national.scope.kapalIncluded,true);
assert.equal(national.summaryKpi.primer.totalSertifikat,6);
assert.ok(national.recentActivities.some(x=>x.serviceName==='CPIB Kapal'));
for(const q of globalThis.dashboardQueries.filter(q=>!q.sql.includes('hc.tb_kota')))assert.ok(String(q.options.replacements.startDate).startsWith('2026-01-01'));
assert.ok(globalThis.dashboardQueries.some(q=>q.sql.includes('no_cbib AS recordId')));
console.log('PASS: seeded dashboard results, cross-year trends, scope SQL, city-to-UPT attribution, deduplication, national kapal.');