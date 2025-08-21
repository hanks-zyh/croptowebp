export type StepStatus = 'pending' | 'active' | 'completed' | 'error';

export interface ProcessingStep {
  id: number;
  name: string;
  description: string;
  status: StepStatus;
  inputUrl: string | null;
  outputUrl: string | null;
  processFunction: (url: string) => Promise<string>;
}

export interface ProcessedImage {
  id: string;
  originalFile: File;
  originalUrl: string;
  steps: ProcessingStep[];
  status: 'processing' | 'completed' | 'error';
  finalSize: number | null;
  finalDimensions: { width: number; height: number } | null;
  error: string | null;
}
