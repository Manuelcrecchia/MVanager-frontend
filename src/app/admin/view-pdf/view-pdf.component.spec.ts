import { ViewPdfComponent } from './view-pdf.component';

describe('ViewPdfComponent', () => {
  const createComponent = () => new ViewPdfComponent(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

  it('should be exported', () => {
    expect(ViewPdfComponent).toBeTruthy();
  });

  it('ritorna ai filtri della lista di partenza anche dopo un PDF firmato', () => {
    const navigate = jasmine.createSpy('navigate');
    const route = { snapshot: { queryParamMap: { get: (key: string) => key === 'fromQuoteList' ? '1' : null } } };
    const component = new ViewPdfComponent({} as any, {} as any, { navigate } as any, route as any, {} as any);
    component.signedPdfMode = true;

    component.back();

    expect(navigate).toHaveBeenCalledOnceWith(['/homeAdmin', 'quotesHome'], { queryParams: {} });
  });

  it('changes zoom in bounded steps', () => {
    const component = createComponent();
    component.currentPdfZoom = 1;

    component.zoomPdf(1);
    expect(component.currentPdfZoom).toBe(1.25);

    component.zoomPdf(-1, 2);
    expect(component.currentPdfZoom).toBe(0.75);
  });

  it('sends percentage zoom to the desktop renderer', () => {
    const component = createComponent();
    Object.defineProperty(component, 'mobilePdfViewer', { value: false });
    component.currentPdfZoom = 1;
    component.zoomPdf(1);
    expect(component.currentPdfZoom).toBe(1.25);
    expect(component.pdfZoom).toBe(125);
  });

  it('commits a mobile pinch only when the gesture ends', () => {
    const component = createComponent();
    component.currentPdfZoom = 1;
    const preventDefault = jasmine.createSpy('preventDefault');
    const stopImmediatePropagation = jasmine.createSpy('stopImmediatePropagation');
    const event = (type: string, touches: Array<{ clientX: number; clientY: number }>) => ({
      type,
      touches,
      preventDefault,
      stopImmediatePropagation,
    }) as unknown as TouchEvent;

    (component as any).blockNativePdfPinch(event('touchstart', [
      { clientX: 0, clientY: 0 },
      { clientX: 100, clientY: 0 },
    ]));
    (component as any).blockNativePdfPinch(event('touchmove', [
      { clientX: 0, clientY: 0 },
      { clientX: 150, clientY: 0 },
    ]));

    expect(component.currentPdfZoom).toBe(1);
    expect(component.mobilePinchPreview).toBe(1.5);

    (component as any).blockNativePdfPinch(event('touchend', [
      { clientX: 0, clientY: 0 },
    ]));

    expect(component.currentPdfZoom).toBe(1.5);
    expect(component.mobilePinchPreview).toBe(1);
    expect(preventDefault).toHaveBeenCalled();
    expect(stopImmediatePropagation).toHaveBeenCalled();
  });

  it('reveals fitted and next mobile pages below the sticky toolbar', () => {
    const component = createComponent();
    Object.defineProperty(component, 'mobileWebPdfViewer', { value: true });
    const shell = { scrollTop: 239, scrollLeft: 80 };
    component.pdfShell = { nativeElement: shell } as any;
    component.resetPdfZoom();
    expect(shell.scrollTop).toBe(0);
    expect(shell.scrollLeft).toBe(0);
    shell.scrollTop = 239;
    component.mobilePdfPages = 2;
    component.changeMobilePdfPage(1);
    expect(shell.scrollTop).toBe(0);
  });

  it('keeps mobile page navigation within the loaded document', () => {
    const component = createComponent();
    component.onMobilePdfLoaded({ numPages: 3 });

    component.changeMobilePdfPage(1);
    component.changeMobilePdfPage(1);
    component.changeMobilePdfPage(1);
    expect(component.mobilePdfPage).toBe(3);

    component.changeMobilePdfPage(-1);
    expect(component.mobilePdfPage).toBe(2);
  });
});
