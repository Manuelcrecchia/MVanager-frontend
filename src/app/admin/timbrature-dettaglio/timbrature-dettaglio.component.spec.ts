import { TimbratureDettaglioComponent } from './timbrature-dettaglio.component';

describe('TimbratureDettaglioComponent', () => {
  it('should be exported', () => {
    expect(TimbratureDettaglioComponent).toBeTruthy();
  });
});

describe('Richiesta registro dai dettagli timbrature',()=>{
  it('trasmette ID interno, dipendente e data e ignora sedi e tag indipendenti',()=>{
    const navigate=jasmine.createSpy('navigate');
    const page=new TimbratureDettaglioComponent({} as any,{} as any,{hasFeature:()=>true,hasPermission:()=>true} as any,{navigate} as any,{} as any);
    page.employeeId=2;page.date='2026-11-29';
    page.requestRegister({customerId:'1001'});
    expect(navigate).toHaveBeenCalledOnceWith(['/homeAdmin/listCustomer','1001','work-registers'],{queryParams:{employeeId:2,workDate:'2026-11-29'}});
    page.requestRegister({customerId:'__tag_x__',targetType:'standalone'});page.requestRegister({customerId:'sede',targetType:'warehouse'});
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
