import { RiepilogoPresenzeEditabileComponent } from './riepilogo-presenze-editabile.component';

describe('RiepilogoPresenzeEditabileComponent', () => {
  it('should be exported', () => {
    expect(RiepilogoPresenzeEditabileComponent).toBeTruthy();
  });
});

describe('Somma assenze nel riepilogo',()=>{
 it('somma tutte le voci della stessa assenza prima del conteggio dei residui',()=>{
  const component:any=Object.create(RiepilogoPresenzeEditabileComponent.prototype);
  component.globalService={getAttendanceWorkCategoryLabel:()=> 'Lavoro'};
  const employee:any={tipologie:{Lavoro:['0.00'],ferie:['0.00']},vociGiorno:[[{categoria:'ferie',ore:'1.50'},{categoria:'ferie',ore:'2.25'},{categoria:'Lavoro',ore:'4'}]]};
  component.sincronizzaTipologie(employee,0);
  expect(employee.tipologie.ferie[0]).toBe('3.75');expect(employee.tipologie.Lavoro[0]).toBe('4.00');
 });
});
