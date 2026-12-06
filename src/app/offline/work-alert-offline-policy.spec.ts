import {isOfflineRead,isProtectedWrite} from './offline-policy';

describe('Avvisi e letture: stato aggiornato dal server',()=>{
  it('does not cache overview or reading history while retaining existing customer reads and protected edits',()=>{
    expect(isOfflineRead('GET','/customers/1/work-alerts')).toBeFalse();
    expect(isOfflineRead('GET','/customers/1/work-alerts/2/history')).toBeFalse();
    expect(isOfflineRead('GET','/customers/1/work-alerts/history')).toBeFalse();
    expect(isOfflineRead('GET','/customers/1')).toBeTrue();
    expect(isProtectedWrite('PUT','/customers/1/work-alerts/2')).toBeTrue();
  });
});
