import { ChangeDetectionStrategy, Component } from '@angular/core';
import { EditorPanel } from './features/editor/editor-panel';
import { FeedbackPanel } from './features/feedback/feedback-panel';
import { AppHeader } from './features/header/app-header';

@Component({
  selector: 'app-root',
  imports: [AppHeader, EditorPanel, FeedbackPanel],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
