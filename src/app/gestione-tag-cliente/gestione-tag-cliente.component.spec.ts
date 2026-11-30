import { GestioneTagClienteComponent } from './gestione-tag-cliente.component';
import { of } from 'rxjs';

describe('GestioneTagClienteComponent', () => {
  it('shows the public annual code while retaining the internal customer identifier for API calls', () => {
    const http = { post: jasmine.createSpy('post').and.returnValue(of({ tagCode: '10/2027', posizioneTag: 'Ingresso' })) };
    const component = new GestioneTagClienteComponent(
      { snapshot: { paramMap: { get: () => '900' } } } as any,
      http as any, { url: '/api/', headers: {} } as any,
    );
    component.ngOnInit();
    expect(component.tagCode).toBe('10/2027');
    expect(component.numeroCliente).toBe('900');
    expect(http.post.calls.mostRecent().args[1]).toEqual({ numeroCliente: '900' });
    expect(component.posizioneTag).toBe('Ingresso');
  });
  it('does not suggest a bare numeric code when the server has no annual code', () => {
    const component = new GestioneTagClienteComponent({ snapshot: { paramMap: { get: () => '900' } } } as any,
      { post: () => of({ posizioneTag: '' }) } as any, { url: '/api/', headers: {} } as any);
    component.ngOnInit();
    expect(component.tagCode).toBe('');
  });
});
