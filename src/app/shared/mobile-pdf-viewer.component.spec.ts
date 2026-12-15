import { TestBed } from '@angular/core/testing';
import { MobilePdfViewerComponent, supportsMobilePdfRendering } from './mobile-pdf-viewer.component';

describe('Mobile PDF compatibility boundary', () => {
  it('detects the modern browser PDF capability', () => {
    expect(supportsMobilePdfRendering()).toBeTrue();
  });

  it('never imports PDF.js on an unsupported WebView', async () => {
    const component = new MobilePdfViewerComponent({} as any);
    component.unavailable = true;
    const load = spyOn<any>(component, 'loadModule');
    await component.ngAfterViewInit();
    expect(load).not.toHaveBeenCalled();
  });

  it('offers a download when loading the renderer fails', async () => {
    const component = new MobilePdfViewerComponent({} as any);
    spyOn<any>(component, 'loadModule').and.rejectWith(new Error('unsupported engine'));
    await component.ngAfterViewInit();
    expect(component.unavailable).toBeTrue();
  });

  it('forwards zoom changes to the renderer rather than stretching its host', () => {
    const component = new MobilePdfViewerComponent({} as any);
    const setInput = jasmine.createSpy('setInput');
    (component as any).viewer = { setInput };
    component.zoom = 1.75;
    component.ngOnChanges();
    expect(setInput).toHaveBeenCalledWith('zoom', 1.75);
  });

  it('creates the existing renderer lazily on modern browsers', async () => {
    await TestBed.configureTestingModule({ imports: [MobilePdfViewerComponent] }).compileComponents();
    const fixture = TestBed.createComponent(MobilePdfViewerComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.unavailable).toBeFalse();
    const viewer = (fixture.componentInstance as any).viewer;
    expect(viewer).toBeDefined();
    // An absolutely positioned PDF.js viewport otherwise has zero height and
    // never paints its page, despite reporting the document as loaded.
    expect(viewer.location.nativeElement.style.width).toBe('100%');
    expect(viewer.location.nativeElement.style.height).toBe('100%');
    fixture.destroy();
  });
});
