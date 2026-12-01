import { Directive, HostBinding, Input, OnInit } from '@angular/core';
import { BadgePriorityService } from '../service/badge-priority.service';

@Directive({ selector: '[mvBadgePriority]', standalone: true })
export class BadgePriorityDirective implements OnInit {
  @Input() mvBadgePriority = 'GENERAL';
  constructor(private badges: BadgePriorityService) {}
  ngOnInit(): void { this.badges.start(); }
  private get priority(): string { return this.badges.priority([{ category: this.mvBadgePriority, count: 1 }]); }
  @HostBinding('class.mv-badge-priority') readonly badge = true;
  @HostBinding('class.mv-priority-low') get low(): boolean { return this.priority === 'low'; }
  @HostBinding('class.mv-priority-medium') get medium(): boolean { return this.priority === 'medium'; }
  @HostBinding('class.mv-priority-high') get high(): boolean { return this.priority === 'high'; }
  @HostBinding('attr.title') get title(): string { return `Importanza ${this.badges.label(this.mvBadgePriority).toLowerCase()}`; }
}
