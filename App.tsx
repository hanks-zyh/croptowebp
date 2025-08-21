
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { useImageProcessing } from './hooks/useImageProcessing';
import { ProcessingStep, StepStatus, ProcessedImage } from './types';
import Icon from './components/Icon';
import Spinner from './components/Spinner';

// Helper to format file size
const formatBytes = (bytes: number, decimals = 2) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// Helper to calculate file size from base64 string
const getBase64Size = (base64: string): number => {
    if (!base64.startsWith('data:image/webp;base64,')) return 0;
    const stringLength = base64.length - 'data:image/webp;base64,'.length;
    const sizeInBytes = 4 * Math.ceil(stringLength / 3) * 0.5624896334383812;
    return sizeInBytes;
};

// Helper to get image dimensions from a URL
const getImageDimensions = (url: string): Promise<{ width: number; height: number; }> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.width, height: img.height });
        img.onerror = (err) => reject(err);
        img.src = url;
    });
};


// Helper component for displaying each step in the workflow
const StepIndicator: React.FC<{ step: ProcessingStep, isActive: boolean }> = ({ step, isActive }) => {
    const getStatusClasses = () => {
        if (step.status === 'completed') {
            return 'border-green-500 bg-green-500/10';
        }
        if (isActive) {
            return 'border-blue-500 bg-blue-500/10';
        }
        return 'border-slate-600 bg-slate-800/50';
    };

    const getIcon = () => {
        if (step.status === 'completed') {
            return <Icon name="check" className="w-5 h-5 text-green-400" />;
        }
        if (step.status === 'active') {
             return <Spinner />;
        }
        if(step.id === 1) return <Icon name="crop" className="w-5 h-5 text-slate-400"/>
        if(step.id === 2) return <Icon name="compress" className="w-5 h-5 text-slate-400"/>
        return null;
    }

    return (
        <div className="flex items-center">
            <div className={`flex-shrink-0 flex items-center justify-center w-12 h-12 rounded-full border-2 transition-all duration-300 ${getStatusClasses()}`}>
                {getIcon()}
            </div>
            <div className="ml-4">
                <h3 className={`font-bold text-sm ${isActive || step.status === 'completed' ? 'text-white' : 'text-slate-400'}`}>{step.name}</h3>
                <p className="text-xs text-slate-500">{step.description}</p>
            </div>
        </div>
    );
};

const App: React.FC = () => {
    const { autoCrop, compressToWebP } = useImageProcessing();
    const [images, setImages] = useState<ProcessedImage[]>([]);
    const [activeImageId, setActiveImageId] = useState<string | null>(null);

    const initialSteps = useMemo((): Omit<ProcessingStep, 'inputUrl' | 'outputUrl' | 'status'>[] => [
        { id: 1, name: 'Auto-Crop', description: 'Crop to subject bounds', processFunction: autoCrop },
        { id: 2, name: 'Compress', description: 'Convert to WebP & get size', processFunction: compressToWebP },
    ], [autoCrop, compressToWebP]);

    const checkerboardStyle: React.CSSProperties = {
        backgroundImage: `
            linear-gradient(45deg, #475569 25%, transparent 25%),
            linear-gradient(-45deg, #475569 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, #475569 75%),
            linear-gradient(-45deg, transparent 75%, #475569 75%)
        `,
        backgroundSize: '20px 20px',
        backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
        backgroundColor: '#334155', // slate-700
    };
    
    const updateImageState = (id: string, updates: Partial<ProcessedImage> | ((img: ProcessedImage) => Partial<ProcessedImage>)) => {
        setImages(prevImages => prevImages.map(img => {
            if (img.id === id) {
                const newValues = typeof updates === 'function' ? updates(img) : updates;
                return { ...img, ...newValues };
            }
            return img;
        }));
    };

    const processImageWorkflow = useCallback(async (imageId: string) => {
        // Use a function for setImages to get the latest state
        setImages(currentImages => {
            const imageIndex = currentImages.findIndex(img => img.id === imageId);
            if (imageIndex === -1) return currentImages;
            
            const image = currentImages[imageIndex];

            (async () => {
                let currentUrl = image.originalUrl;

                for (let i = 0; i < image.steps.length; i++) {
                    const step = image.steps[i];
                    
                    updateImageState(imageId, (img) => ({
                      steps: img.steps.map(s => s.id === step.id ? { ...s, status: 'active' } : s)
                    }));

                    try {
                        const outputUrl = await step.processFunction(currentUrl);
                        if (!outputUrl) throw new Error(`Step "${step.name}" failed.`);
                        
                        currentUrl = outputUrl;

                        updateImageState(imageId, (img) => ({
                            steps: img.steps.map(s => s.id === step.id ? { ...s, status: 'completed', outputUrl } : s)
                        }));

                    } catch (err) {
                         updateImageState(imageId, {
                            status: 'error',
                            error: (err as Error).message,
                            steps: image.steps.map(s => s.id === step.id ? { ...s, status: 'error' } : s)
                        });
                        return; // Stop processing this image
                    }
                }
                
                // Finalize
                const finalUrl = currentUrl;
                const sizeInBytes = getBase64Size(finalUrl);
                const dimensions = await getImageDimensions(finalUrl);

                updateImageState(imageId, {
                    status: 'completed',
                    finalSize: sizeInBytes,
                    finalDimensions: dimensions,
                });
            })();

            return currentImages;
        });

    }, []);


    const handleStartOver = useCallback(() => {
        setImages([]);
        setActiveImageId(null);
    }, []);

    const handleIncomingFile = useCallback((file: File) => {
        if (file && file.type.startsWith('image/')) {
            const imageUrl = URL.createObjectURL(file);
            const newImageId = `${Date.now()}-${file.name}`;
            
            const newImage: ProcessedImage = {
                id: newImageId,
                originalFile: file,
                originalUrl: imageUrl,
                steps: initialSteps.map(step => ({ 
                    ...step, 
                    status: 'pending', 
                    inputUrl: null, 
                    outputUrl: null 
                })),
                status: 'processing',
                finalSize: null,
                finalDimensions: null,
                error: null,
            };

            setImages(prev => [...prev, newImage]);
            setActiveImageId(newImageId);
        }
    }, [initialSteps]);

    // Effect to run the workflow when a new image is added
    useEffect(() => {
        const imageToProcess = images.find(img => 
            img.status === 'processing' && 
            img.steps.every(s => s.status === 'pending')
        );

        if (imageToProcess) {
            processImageWorkflow(imageToProcess.id);
        }
    }, [images, processImageWorkflow]);


    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            handleIncomingFile(file);
        }
        // Reset the input value to allow uploading the same file again
        event.target.value = '';
    };
    
    const handlePaste = useCallback((event: ClipboardEvent) => {
        const items = event.clipboardData?.items;
        if (!items) return;
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const file = items[i].getAsFile();
                if (file) {
                    handleIncomingFile(file);
                    event.preventDefault();
                    break;
                }
            }
        }
    }, [handleIncomingFile]);

    useEffect(() => {
        document.addEventListener('paste', handlePaste);
        return () => {
            document.removeEventListener('paste', handlePaste);
        };
    }, [handlePaste]);
    
    const activeImage = useMemo(() => images.find(img => img.id === activeImageId), [images, activeImageId]);

    const getDownloadFilename = (file: File | null) => {
        if (!file) return 'processed-image.webp';
        const name = file.name.substring(0, file.name.lastIndexOf('.'));
        return `${name}-processed.webp`;
    }

    const renderMainContent = () => {
        if (!activeImage) {
            return (
                 <div className="w-full max-w-xl mx-auto">
                     <label
                         htmlFor="file-upload"
                         className="relative block w-full rounded-lg border-2 border-dashed border-slate-600 p-12 text-center hover:border-slate-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 cursor-pointer bg-slate-800/50"
                     >
                         <Icon name="upload" className="mx-auto h-12 w-12 text-slate-400" />
                         <span className="mt-2 block text-sm font-medium text-slate-300">
                             Click to upload or drag and drop
                         </span>
                         <span className="mt-1 block text-xs text-slate-500">
                            Or paste an image anywhere (Ctrl+V)
                         </span>
                         <input id="file-upload" name="file-upload" type="file" className="sr-only" onChange={handleFileChange} accept="image/*" />
                     </label>
                 </div>
            );
        }
        
        const finalImage = activeImage.steps[activeImage.steps.length - 1]?.outputUrl;

        return (
             <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
                {/* Workflow Steps */}
                <div className="space-y-6">
                    <div className="space-y-4 relative">
                        {activeImage.steps.map((step, index) => (
                           <React.Fragment key={step.id}>
                             <StepIndicator step={step} isActive={step.status === 'active'} />
                             {index < activeImage.steps.length - 1 && (
                                 <div className="absolute left-[22px] top-12 bottom-12 w-0.5 bg-slate-700 -z-10" style={{height: 'calc(100% - 96px)'}}></div>
                             )}
                           </React.Fragment>
                        ))}
                    </div>
                    {activeImage.error && <p className="text-red-400 text-sm mt-4">Error: {activeImage.error}</p>}
                </div>
                
                {/* Image Preview */}
                <div className="flex justify-center items-center bg-slate-800/50 rounded-lg p-4 min-h-[300px]">
                    {activeImage.status === 'processing' && !finalImage && <Spinner />}
                    
                    {activeImage.status !== 'completed' && activeImage.status !== 'error' && !finalImage && (
                        <div className="text-center">
                            <h3 className="text-lg font-bold text-white mb-3">Original</h3>
                            <div
                                style={checkerboardStyle}
                                className="relative inline-block p-2 rounded-lg shadow-2xl"
                            >
                                <img src={activeImage.originalUrl} alt="Original" className="max-w-full max-h-[400px] mx-auto rounded-md" />
                            </div>
                        </div>
                    )}

                    {finalImage && (
                         <div className="text-center">
                             <h3 className="text-lg font-bold text-white mb-3">Final Result</h3>
                             <div 
                                 style={checkerboardStyle}
                                 className="relative inline-block p-2 rounded-lg shadow-2xl"
                             >
                                 <img src={finalImage} alt="Processed result" className="max-w-full max-h-[400px] mx-auto rounded-md" />
                                 {activeImage.finalSize !== null && activeImage.finalDimensions && (
                                    <div className="absolute bottom-4 right-4 bg-black/60 backdrop-blur-sm text-white text-xs font-semibold px-2.5 py-1.5 rounded-full flex items-center space-x-2">
                                        <span>{`${activeImage.finalDimensions.width}x${activeImage.finalDimensions.height}`}</span>
                                        <span className="text-slate-400 font-light">|</span>
                                        <span>{formatBytes(activeImage.finalSize)}</span>
                                    </div>
                                 )}
                             </div>
                             <a
                                 href={finalImage}
                                 download={getDownloadFilename(activeImage.originalFile)}
                                 className="mt-6 inline-flex items-center px-6 py-2.5 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-900 focus:ring-indigo-500"
                             >
                                 <Icon name="download" className="w-5 h-5 mr-2" />
                                 Download WebP
                             </a>
                         </div>
                    )}
                </div>
            </div>
        );
    }
    
    return (
        <div className="min-h-screen text-white flex flex-col justify-between p-4">
            <div className="w-full max-w-4xl mx-auto flex-grow">
                <header className="text-center mb-10 mt-10">
                    <h1 className="text-5xl font-extrabold tracking-tight ">ImageFlow Studio</h1>
                    <p className="mt-4 text-lg text-slate-400">A streamlined workflow to crop & compress your images.</p>
                </header>
                <main>
                    {renderMainContent()}
                    <div className="mt-8 w-full flex justify-center text-blue-400"><a href="https://www.remove.bg/" target="_blank" rel="noopener noreferrer">Remove bg</a></div>
                </main>
            </div>
            
            {images.length > 0 && (
                <footer className="w-full bg-slate-900/80 backdrop-blur-sm sticky bottom-0 border-t border-slate-700/50 mt-12 py-4">
                    <div className="w-full max-w-6xl mx-auto px-4 flex justify-between items-center">
                        <div className="flex items-center gap-4 overflow-x-auto py-2">
                           {images.map(image => {
                               const finalUrl = image.steps[image.steps.length - 1]?.outputUrl;
                               return (
                                   <button 
                                       key={image.id} 
                                       onClick={() => setActiveImageId(image.id)}
                                       className={`flex-shrink-0 w-24 h-24 rounded-lg overflow-hidden border-2 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-900 focus:ring-indigo-500 ${activeImageId === image.id ? 'border-indigo-500' : 'border-slate-600 hover:border-slate-500'}`}
                                       style={checkerboardStyle}
                                   >
                                        {(image.status === 'completed' && finalUrl) ? (
                                             <img src={finalUrl} alt={image.originalFile.name} className="w-full h-full object-cover"/>
                                        ) : image.status === 'processing' ? (
                                            <div className="w-full h-full flex items-center justify-center bg-slate-800/50">
                                                <Spinner />
                                            </div>
                                        ) : (
                                             <img src={image.originalUrl} alt={image.originalFile.name} className="w-full h-full object-cover"/>
                                        )}
                                   </button>
                               )
                           })}
                        </div>
                        <button
                            onClick={handleStartOver}
                            className="flex-shrink-0 text-center text-sm text-slate-400 hover:text-red-400 transition-colors duration-200 py-2 px-4 rounded-md hover:bg-red-500/10"
                            title="Clear all images"
                        >
                            Start Over
                        </button>
                    </div>
                </footer>
            )}
        </div>
    );
};

export default App;
