import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { GlobalService } from '../../service/global.service';
import { Router } from '@angular/router';
@Component({
  selector: 'app-leave-settings',
  templateUrl: './leave-settings.component.html',
  styleUrls: ['./leave-settings.component.css'],
})
export class LeaveSettingsComponent implements OnInit {
  readonly sharedEditor = 'leave-settings';
  limit: number = 0;
  message: string = '';

  constructor(private http: HttpClient, private global: GlobalService,private router: Router,) {}

  readonly realtimeResources = ['settings'];
  limitReady = false;
  private savedLimit = 0;
  refreshRealtimeData(): boolean | void {
    if (this.limit !== this.savedLimit) return false;
    this.loadLimit();
  }
  ngOnInit(): void { this.loadLimit(); }
  private loadLimit(): void {
    const initial = this.limit;
    this.http.get(`${this.global.url}admin/settings/leave-limit`).subscribe({
      next: (res: any) => {
        this.limitReady = true;
        if (this.limit === initial) this.savedLimit = this.limit = res.leaveLimitDays ?? 0;
      },
      error: (err) => {
        console.error('Errore caricamento impostazioni ferie:', err);
        alert('Errore durante il caricamento delle impostazioni');
      },
    });
  }

  saveLimit(): void {
    const value = this.limit;
    this.http
      .post(`${this.global.url}admin/settings/leave-limit`, {
        leaveLimitDays: this.limit,
      })
      .subscribe({
        next: (res: any) => { this.savedLimit = value; this.message = res.message; },
        error: () =>
          (this.message = 'Errore durante il salvataggio delle impostazioni.'),
      });
  }
   back() {
    this.router.navigateByUrl('/homeAdmin');
  }
  
}
