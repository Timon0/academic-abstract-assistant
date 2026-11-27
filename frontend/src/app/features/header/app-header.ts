import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Icon } from '../../shared/icon';
import { ExportButton } from './export-button';
import { TitleEditor } from './title-editor';

interface DisciplineOption {
  readonly value: string;
  readonly label: string;
  readonly available: boolean;
}

const DEFAULT_DISCIPLINE = 'hci-cs';

/** Only HCI is supported; the others are shown as upcoming (disabled). */
export const DISCIPLINES: readonly DisciplineOption[] = [
  { value: 'hci-cs', label: 'HCI - Computer Science', available: true },
  { value: 'ai-cs', label: 'Artificial Intelligence - Computer Science', available: false },
  { value: 'ds-cs', label: 'Data Science - Computer Science', available: false },
  { value: 'se-cs', label: 'Software Engineering - Computer Science', available: false },
  { value: 'is', label: 'Information Systems', available: false },
];

@Component({
  selector: 'app-header',
  imports: [ExportButton, Icon, TitleEditor],
  templateUrl: './app-header.html',
  styleUrl: './app-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppHeader {
  protected readonly disciplines = DISCIPLINES;
  protected readonly defaultDiscipline = DEFAULT_DISCIPLINE;
  // Only HCI is enabled, so the select is not bound to state yet; bind it (and pass the
  // selected label to the export) once more disciplines become available.
  protected readonly defaultDisciplineLabel =
    DISCIPLINES.find((d) => d.value === DEFAULT_DISCIPLINE)?.label ?? '';
}
