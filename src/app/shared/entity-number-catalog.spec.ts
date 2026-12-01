import {EntityNumberCatalog,compareBusinessNumbers,invoiceNumber,businessDate} from './entity-number-catalog';
describe('numeri annuali visibili e identificativi interni',()=>{
 it('legge le risposte HTTP JSON ricevute come testo senza confondere anni e aziende',()=>{
  const catalog=new EntityNumberCatalog();
  const body=JSON.stringify([{numeroCliente:'10',numeroClienteDisplay:'10/2026'},{numeroCliente:'950',numeroClienteDisplay:'10/2027',numeroPreventivo:'950',numeroPreventivoDisplay:'10/2027'}]);
  catalog.observe(body,'azienda-a');
  expect(catalog.format('customer','10','azienda-a')).toBe('10/2026');
  expect(catalog.format('customer','950','azienda-a')).toBe('10/2027');
  expect(catalog.format('quote','950','azienda-a')).toBe('10/2027');
  expect(catalog.format('customer','950','azienda-b')).toBe('950');
  expect(()=>catalog.observe('Dati salvati','azienda-a')).not.toThrow();
  expect(()=>catalog.observe('{JSON incompleto','azienda-a')).not.toThrow();
  expect(catalog.format('customer','950','azienda-a')).toBe('10/2027');
 });
 it('mantiene il numero disponibile dopo un riavvio offline e considera il fuso italiano',()=>{
  const values=new Map<string,string>(),storage={getItem:(key:string)=>values.get(key)||null,setItem:(key:string,value:string)=>{values.set(key,value);}};
  new EntityNumberCatalog(storage).observe({numeroCliente:'900',numeroClienteDisplay:'1/2027'},'sami');
  expect(new EntityNumberCatalog(storage).format('customer','900','sami')).toBe('1/2027');
  expect(new EntityNumberCatalog(storage).format('customer','900','emmeci')).toBe('900');
  expect(businessDate(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01-01');
 });
 it('conserva gli ID e separa aziende, clienti e preventivi anche in cache',()=>{
  const catalog=new EntityNumberCatalog(),body={numeroCliente:'900',numeroClienteDisplay:'1/2027',numeroPreventivo:'900',numeroPreventivoDisplay:'120/2026'};
  catalog.observe(body,'sami');catalog.observe({customerId:'900',customerIdDisplay:'40/2026'},'emmeci');
  expect(catalog.format('customer','900','sami')).toBe('1/2027');expect(catalog.format('quote','900','sami')).toBe('120/2026');
  expect(catalog.format('customer','900','emmeci')).toBe('40/2026');expect(catalog.format('customer','900','other')).toBe('900');
  expect(body.numeroCliente).toBe('900');expect(catalog.format('customer','1/2027','sami')).toBe('1/2027');
 });
 it('ordina prima per anno e poi per progressivo e mantiene il numero fiscale originale',()=>{
  expect(compareBusinessNumbers('1/2027','900/2026')).toBeGreaterThan(0);expect(compareBusinessNumbers('10/2027','2/2027')).toBeGreaterThan(0);
  expect(invoiceNumber({number:'1',series:'A',year:2027,numberFormatVersion:1})).toBe('A/1/2027');
  expect(invoiceNumber({number:'2027',series:'A',year:2027,numberFormatVersion:1})).toBe('A/2027/2027');
  expect(invoiceNumber({number:'1',series:'A',year:2026,numberFormatVersion:0})).toBe('A/1');
 });
 it('mantiene l’ordinamento italiano naturale per codici lunghi, accenti e zeri iniziali',()=>{
  const values=['10/2027','2/2027','900/2026','0002/2027','90071992547409930/2027','90071992547409929/2027','Cliente 10','Clìente 2','cliente 02','A-10','A-2'];
  const original=(left:string,right:string)=>{const a=left.match(/^(\d+)\/(\d{4})$/),b=right.match(/^(\d+)\/(\d{4})$/);return a&&b ? Number(a[2])-Number(b[2])||a[1].localeCompare(b[1],'it',{numeric:true}) : left.localeCompare(right,'it',{numeric:true,sensitivity:'base'});};
  for(const a of values)for(const b of values)expect(Math.sign(compareBusinessNumbers(a,b))).toBe(Math.sign(original(a,b)));
 });

});
