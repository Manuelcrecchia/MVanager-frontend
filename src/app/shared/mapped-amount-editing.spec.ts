import { GlobalService } from '../service/global.service';
import { AddQuoteComponent } from '../admin/add-quote/add-quote.component';
import { EditQuoteComponent } from '../admin/edit-quote/edit-quote.component';
import { AddCustomerComponent } from '../admin/add-customer/add-customer.component';
import { EditCustomerComponent } from '../admin/edit-customer/edit-customer.component';

const price: any = {key:'price',dbColumn:'prezzo',label:'Prezzo',type:'money',defaultValue:'0.00',required:true};
const note: any = {key:'note',dbColumn:'note',label:'Note',type:'text'};
const total: any = {key:'total',dbColumn:'totale',type:'money',calculation:{mode:'sum',sourceFields:['price']}};

describe('digitazione degli importi nei moduli clienti e preventivi', () => {
  for (const [Component,scope] of [[AddQuoteComponent,'quote'],[EditQuoteComponent,'quote'],[AddCustomerComponent,'customer'],[EditCustomerComponent,'customer']] as const) {
    it(`${Component.name}: consente di svuotare lo zero, digitare e ricalcolare senza reinserire il predefinito`, () => {
      const service = new GlobalService({token:'',userCode:'',permissions:[]} as any,{tenant:'test',tenantLabel:'Test'} as any,{} as any);
      (service as any).tenantConfig = {quoteConfig:{fieldMapping:{[scope]:{fields:[price,note,total]}}}};
      const model: any = {};
      service.applyFieldDefaults(scope,model);
      expect(model.prezzo).toBe(0);
      const page: any = Object.assign(Object.create(Component.prototype), {
        globalService:service,quoteModelService:model,customerModelService:model,
        editedFields:new Set<string>(),validationErrors:{},
        refreshVisibleQuoteFields:()=>{},refreshVisibleCustomerFields:()=>{},
      });
      page.updateField(price,'');
      expect(model.prezzo).toBe('');
      expect(model.price).toBe('');
      expect(service.getMissingRequiredFields(scope,model)).toContain('Prezzo');
      page.updateField(note,'Modifica di un altro campo');
      expect(model.prezzo).toBe('');
      for (const input of ['1','10','100','1000','1000,','1000,5']) {
        page.updateField(price,input);
        expect(model.prezzo).toBe(input);
      }
      expect(model.totale).toBe(1000.5);
      page.updateField(price,'0');
      expect(model.prezzo).toBe('0');
      expect(service.getMissingRequiredFields(scope,model)).not.toContain('Prezzo');
      const other: any = {};
      service.applyFieldDefaults(scope,other);
      expect(other.prezzo).toBe(0);
    });
  }
});
