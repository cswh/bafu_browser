// Global variables
let manifest = null;
let currentFilePath = '';

// DOM elements
const versionSelect = document.getElementById('version-select');
const formatSelect = document.getElementById('format-select');
const fileSelect = document.getElementById('file-select');
const loadButton = document.getElementById('load-button');
const contentDiv = document.getElementById('content');

// Helper function to get URL parameters
function getUrlParams() {
    const params = new URLSearchParams(window.location.search);
    return {
        version: params.get('version') || '',
        format: params.get('format') || '',
        file: params.get('file') || ''
    };
}

// Helper function to update URL parameters without reloading
function updateUrlParams(version, format, file) {
    const params = new URLSearchParams();
    if (version) params.set('version', version);
    if (format) params.set('format', format);
    if (file) params.set('file', file);
    
    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.pushState({}, '', newUrl);
}

// Helper function to set dropdown value
function setDropdownValue(selectElement, value) {
    for (let i = 0; i < selectElement.options.length; i++) {
        if (selectElement.options[i].value === value) {
            selectElement.selectedIndex = i;
            return true;
        }
    }
    return false;
}

// Initialize the page
async function init() {
    try {
        // Load manifest file
        const manifestResponse = await fetch('./manifest.json');
        if (!manifestResponse.ok) {
            throw new Error('Failed to load manifest file');
        }
        manifest = await manifestResponse.json();
        
        // Populate version dropdown
        const versions = Object.keys(manifest.versions).sort();
        versions.forEach(version => {
            const option = document.createElement('option');
            option.value = version;
            option.textContent = version;
            versionSelect.appendChild(option);
        });

        // Populate format dropdown
        const firstVersion = versions[0];
        const formats = Object.keys(manifest.versions[firstVersion]).sort();
        formats.forEach(format => {
            const option = document.createElement('option');
            option.value = format;
            option.textContent = format;
            formatSelect.appendChild(option);
        });

        // Load files when version or format changes
        versionSelect.addEventListener('change', () => {
            updateUrlParams(versionSelect.value, formatSelect.value, '');
            loadFiles();
        });
        formatSelect.addEventListener('change', () => {
            updateUrlParams(versionSelect.value, formatSelect.value, '');
            loadFiles();
        });

        // Load button click handler
        loadButton.addEventListener('click', () => {
            const filePath = fileSelect.value;
            if (filePath) {
                // Extract just the filename from the path
                const parts = filePath.split('/');
                const fileName = parts[parts.length - 1];
                updateUrlParams(versionSelect.value, formatSelect.value, fileName);
                loadSelectedFile();
            }
        });

        // Load files for initial selection
        await loadFiles();
        
        // Check URL parameters and restore state
        const urlParams = getUrlParams();
        if (urlParams.version || urlParams.format || urlParams.file) {
            await restoreFromUrlParams(urlParams);
        }

    } catch (error) {
        showError('Initialization error: ' + error.message);
        console.error('Init error:', error);
    }
}

// Restore UI state from URL parameters
async function restoreFromUrlParams(params) {
    try {
        // Set version if present
        if (params.version && setDropdownValue(versionSelect, params.version)) {
            // Trigger format population
            const formats = Object.keys(manifest.versions[params.version] || {}).sort();
            formatSelect.innerHTML = '';
            formats.forEach(format => {
                const option = document.createElement('option');
                option.value = format;
                option.textContent = format;
                formatSelect.appendChild(option);
            });
            
            // Set format if present
            if (params.format && setDropdownValue(formatSelect, params.format)) {
                await loadFiles();
                
                // Set file if present
                if (params.file) {
                    // Wait for files to be loaded
                    setTimeout(() => {
                        for (let i = 0; i < fileSelect.options.length; i++) {
                            const optionValue = fileSelect.options[i].value;
                            if (optionValue.includes(params.file)) {
                                fileSelect.selectedIndex = i;
                                // Auto-load the file
                                loadSelectedFile();
                                break;
                            }
                        }
                    }, 100);
                }
            }
        }
    } catch (error) {
        console.error('Error restoring from URL params:', error);
    }
}

// Load available files based on selected version and format
async function loadFiles() {
    try {
        const version = versionSelect.value;
        const format = formatSelect.value;
        
        if (!version || !format) {
            fileSelect.innerHTML = '<option value="">Select version and format first...</option>';
            contentDiv.innerHTML = '<p class="info-box">Please select a database version and data format to view available files.</p>';
            loadButton.disabled = true;
            return;
        }
        
        // Clear existing options
        fileSelect.innerHTML = '<option value="">Select a file...</option>';
        
        // Show loading state
        contentDiv.innerHTML = '<p class="loading">Loading available files...</p>';
        
        // Get files from manifest
        const files = manifest.versions[version]?.[format] || [];
        
        if (files.length === 0) {
            contentDiv.innerHTML = '<p class="error">No XML files found for the selected version and format.</p>';
            loadButton.disabled = true;
            return;
        }

        // Populate file dropdown
        files.forEach(file => {
            const filePath = `./data/${version}/${format}/${file}`;
            const displayName = file.replace(/^process_/, '').replace(/\.xml$/, '');
            
            const option = document.createElement('option');
            option.value = filePath;
            option.textContent = displayName;
            fileSelect.appendChild(option);
        });

        // Update content
        contentDiv.innerHTML = `<p class="info-box">Found <strong>${files.length}</strong> XML files in <strong>${version}/${format}</strong>. Select a file and click "Load" to view its content.</p>`;
        loadButton.disabled = false;

    } catch (error) {
        showError('Error loading files: ' + error.message);
        loadButton.disabled = true;
        console.error('Load files error:', error);
    }
}

// Load and display the selected file
async function loadSelectedFile() {
    try {
        const filePath = fileSelect.value;
        if (!filePath) {
            showError('Please select a file first');
            return;
        }

        currentFilePath = filePath;
        
        // Show loading state
        contentDiv.innerHTML = '<p class="loading">Loading and parsing XML file...</p>';
        
        // Fetch the XML file
        const response = await fetch(filePath);
        
        if (!response.ok) {
            throw new Error(`Failed to load file: ${response.status} ${response.statusText}`);
        }

        const xmlText = await response.text();
        
        // Parse the XML
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
        
        // Display the content
        displayContent(xmlDoc, xmlText);

    } catch (error) {
        showError('Error loading file: ' + error.message);
        console.error('Load file error:', error);
    }
}

// Display the parsed XML content
function displayContent(xmlDoc, xmlText) {
    try {
        // Extract metadata from the XML
        const metadata = extractMetadata(xmlDoc);
        
        // Build the parsed content HTML
        let parsedHtml = '<div class="parsed-content">';
        
        // Add metadata section
        parsedHtml += '<h2>Process Metadata</h2>';
        parsedHtml += '<div class="metadata-grid">';
        
        for (const [key, value] of Object.entries(metadata)) {
            if (value) {
                parsedHtml += `<div class="metadata-item"><strong>${key}:</strong> ${escapeHtml(value)}</div>`;
            }
        }
        
        parsedHtml += '</div>';
        
        // Add flow data section
        parsedHtml += '<h2>Flow Data</h2>';
        parsedHtml += buildFlowDataTree(xmlDoc);
        
        parsedHtml += '</div>';
        
        // Update the content div
        contentDiv.innerHTML = `
            <div class="tabs">
                <button class="tab-button active" onclick="showTab(event, 'parsed')">Parsed View</button>
                <button class="tab-button" onclick="showTab(event, 'raw')">Raw XML</button>
            </div>
            <div id="parsed-content" class="tab-content">${parsedHtml}</div>
            <div id="raw-xml" class="tab-content" style="display:none;"><pre>${escapeHtml(xmlText)}</pre></div>
        `;

    } catch (error) {
        showError('Error displaying content: ' + error.message);
        console.error('Display error:', error);
    }
}

// Extract metadata from the XML document
function extractMetadata(xmlDoc) {
    const metadata = {};
    
    try {
        // Get dataset information
        const dataset = xmlDoc.querySelector('dataset');
        if (dataset) {
            metadata['Generator'] = dataset.getAttribute('generator') || '';
            metadata['Number'] = dataset.getAttribute('number') || '';
            metadata['Timestamp'] = dataset.getAttribute('timestamp') || '';
        }

        // Get process information
        const processInfo = xmlDoc.querySelector('processInformation');
        if (processInfo) {
            const referenceFunction = processInfo.querySelector('referenceFunction');
            if (referenceFunction) {
                metadata['Name'] = referenceFunction.getAttribute('name') || '';
                metadata['Category'] = referenceFunction.getAttribute('category') || '';
                metadata['Subcategory'] = referenceFunction.getAttribute('subCategory') || '';
                metadata['Local Category'] = referenceFunction.getAttribute('localCategory') || '';
                metadata['Local Subcategory'] = referenceFunction.getAttribute('localSubCategory') || '';
                metadata['Unit'] = referenceFunction.getAttribute('unit') || '';
                metadata['Amount'] = referenceFunction.getAttribute('amount') || '';
            }

            const geography = processInfo.querySelector('geography');
            if (geography) {
                metadata['Location'] = geography.getAttribute('location') || '';
                const text = geography.getAttribute('text');
                if (text && text !== 'undefined') {
                    metadata['Geography'] = text;
                }
            }

            const technology = processInfo.querySelector('technology');
            if (technology) {
                const text = technology.getAttribute('text');
                if (text && text !== 'undefined') {
                    metadata['Technology'] = text;
                }
            }

            const timePeriod = processInfo.querySelector('timePeriod');
            if (timePeriod) {
                const startDate = timePeriod.querySelector('startDate');
                const endDate = timePeriod.querySelector('endDate');
                if (startDate && endDate) {
                    metadata['Time Period'] = `${startDate.textContent} to ${endDate.textContent}`;
                }
            }

            const dataSetInfo = processInfo.querySelector('dataSetInformation');
            if (dataSetInfo) {
                metadata['Language'] = dataSetInfo.getAttribute('languageCode') || '';
                metadata['Version'] = dataSetInfo.getAttribute('version') || '';
                metadata['Type'] = dataSetInfo.getAttribute('type') || '';
            }
        }

        // Get source information
        const source = xmlDoc.querySelector('source');
        if (source) {
            metadata['Source Author'] = source.getAttribute('firstAuthor') || '';
            metadata['Source Year'] = source.getAttribute('year') || '';
            metadata['Source Title'] = source.getAttribute('title') || '';
            metadata['Source Publisher'] = source.getAttribute('publisher') || '';
        }

    } catch (error) {
        console.error('Error extracting metadata:', error);
    }
    
    return metadata;
}

// Build a tree view of the flow data
function buildFlowDataTree(xmlDoc) {
    let html = '<div class="tree">';
    
    const exchanges = xmlDoc.querySelectorAll('exchange');
    
    if (exchanges.length === 0) {
        html += '<p>No flow data found</p>';
    } else {
        html += `<p><strong>Total Exchanges:</strong> ${exchanges.length}</p>`;
        
        // Group exchanges by type (input/output)
        const inputs = [];
        const outputs = [];
        
        exchanges.forEach(exchange => {
            const outputGroup = exchange.querySelector('outputGroup');
            const inputGroup = exchange.querySelector('inputGroup');
            
            const exchangeData = {
                name: exchange.getAttribute('name') || 'Unnamed',
                category: exchange.getAttribute('category') || '',
                subCategory: exchange.getAttribute('subCategory') || '',
                localCategory: exchange.getAttribute('localCategory') || '',
                localSubCategory: exchange.getAttribute('localSubCategory') || '',
                location: exchange.getAttribute('location') || '',
                unit: exchange.getAttribute('unit') || '',
                meanValue: exchange.getAttribute('meanValue') || '',
                number: exchange.getAttribute('number') || '',
                generalComment: exchange.getAttribute('generalComment') || '',
                isOutput: !!outputGroup
            };
            
            if (exchangeData.isOutput) {
                outputs.push(exchangeData);
            } else {
                inputs.push(exchangeData);
            }
        });

        // Display outputs
        if (outputs.length > 0) {
            html += '<div class="tree-item"><div class="tree-item-header" onclick="toggleSection(this)">📤 Outputs (' + outputs.length + ')</div>';
            html += '<div class="tree-item-content">';
            outputs.forEach(output => {
                html += `<div class="exchange-item">`;
                html += `<strong>${escapeHtml(output.name)}</strong> (${escapeHtml(output.unit)})`;
                if (output.meanValue) {
                    html += ` - Value: ${escapeHtml(output.meanValue)}`;
                }
                if (output.location) {
                    html += ` - Location: ${escapeHtml(output.location)}`;
                }
                if (output.category) {
                    html += ` - Category: ${escapeHtml(output.category)}`;
                }
                if (output.generalComment && output.generalComment !== 'undefined') {
                    html += `<br><small>${escapeHtml(output.generalComment)}</small>`;
                }
                html += `</div>`;
            });
            html += '</div></div>';
        }

        // Display inputs
        if (inputs.length > 0) {
            html += '<div class="tree-item"><div class="tree-item-header" onclick="toggleSection(this)">📥 Inputs (' + inputs.length + ')</div>';
            html += '<div class="tree-item-content">';
            inputs.forEach(input => {
                html += `<div class="exchange-item">`;
                html += `<strong>${escapeHtml(input.name)}</strong> (${escapeHtml(input.unit)})`;
                if (input.meanValue) {
                    html += ` - Value: ${escapeHtml(input.meanValue)}`;
                }
                if (input.location) {
                    html += ` - Location: ${escapeHtml(input.location)}`;
                }
                if (input.category) {
                    html += ` - Category: ${escapeHtml(input.category)}`;
                }
                if (input.generalComment && input.generalComment !== 'undefined') {
                    html += `<br><small>${escapeHtml(input.generalComment)}</small>`;
                }
                html += `</div>`;
            });
            html += '</div></div>';
        }
    }
    
    html += '</div>';
    return html;
}

// Tab switching functionality
function showTab(event, tabName) {
    const buttons = document.querySelectorAll('.tab-button');
    const contents = document.querySelectorAll('.tab-content');
    
    buttons.forEach(btn => {
        btn.classList.remove('active');
    });
    
    contents.forEach(content => {
        content.style.display = 'none';
    });
    
    event.target.classList.add('active');
    document.getElementById(tabName).style.display = 'block';
}

// Toggle section visibility
function toggleSection(element) {
    const content = element.nextElementSibling;
    if (content.style.display === 'none' || !content.style.display) {
        content.style.display = 'block';
        element.style.backgroundColor = '#f0f0f0';
    } else {
        content.style.display = 'none';
        element.style.backgroundColor = '';
    }
}

// Show error message
function showError(message) {
    contentDiv.innerHTML = `<p class="error">${escapeHtml(message)}</p>`;
    console.error(message);
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Make functions globally available
window.showTab = showTab;
window.toggleSection = toggleSection;
