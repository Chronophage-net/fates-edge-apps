/**
 * Test Runner for Fate's Edge Toolkit
 * Minimal testing framework with assertion support
 */

// Install headless DOM/localStorage/window shims before any production
// module (which may touch these globals at import time) is loaded.
import './support/dom-shim.js';

import { syncManager } from '../js/core/sync/index.js';
import { getState, loadState, saveState } from '../js/core/state.js';

// ===== Test Framework =====

const TESTS = [];
let currentTest = null;
let testResults = [];
let testCount = 0;
let passCount = 0;
let failCount = 0;

// ===== Assertions =====

export function assert(condition, message) {
    if (!condition) {
        throw new Error(message || 'Assertion failed');
    }
}

export function assertEqual(actual, expected, message) {
    if (actual !== expected) {
        throw new Error(`${message || 'Assertion failed'}: expected ${expected}, got ${actual}`);
    }
}

export function assertDeepEqual(actual, expected, message) {
    const actualStr = JSON.stringify(actual);
    const expectedStr = JSON.stringify(expected);
    if (actualStr !== expectedStr) {
        throw new Error(`${message || 'Assertion failed'}: expected ${expectedStr}, got ${actualStr}`);
    }
}

export function assertTrue(value, message) {
    if (value !== true) {
        throw new Error(message || `Expected true, got ${value}`);
    }
}

export function assertFalse(value, message) {
    if (value !== false) {
        throw new Error(message || `Expected false, got ${value}`);
    }
}

export function assertThrows(fn, message) {
    let threw = false;
    try {
        fn();
    } catch (e) {
        threw = true;
    }
    if (!threw) {
        throw new Error(message || 'Expected function to throw');
    }
}

// ===== Test Registration =====

export function describe(name, fn) {
    const suite = { name, tests: [] };
    currentTest = suite;
    fn();
    TESTS.push(suite);
    currentTest = null;
}

export function it(name, fn) {
    if (!currentTest) {
        throw new Error('it() must be called inside describe()');
    }
    currentTest.tests.push({ name, fn });
}

// ===== Test Running =====

export async function runTests() {
    testResults = [];
    testCount = 0;
    passCount = 0;
    failCount = 0;
    
    const results = document.getElementById('test-results');
    const summary = document.getElementById('test-summary');
    const details = document.getElementById('test-details');
    
    if (results) results.innerHTML = '';
    if (details) details.innerHTML = '';
    
    for (const suite of TESTS) {
        for (const test of suite.tests) {
            testCount++;
            const startTime = performance.now();
            let passed = false;
            let error = null;
            
            try {
                // Reset state before each test
                localStorage.removeItem('fates-edge-data');
                loadState();
                
                await test.fn();
                passed = true;
                passCount++;
            } catch (e) {
                error = e;
                failCount++;
            }
            
            const duration = (performance.now() - startTime).toFixed(2);
            
            const result = {
                suite: suite.name,
                name: test.name,
                passed,
                error,
                duration
            };
            testResults.push(result);
            
            // Update UI
            if (results) {
                const div = document.createElement('div');
                div.className = `test-item ${passed ? 'pass' : 'fail'}`;
                div.innerHTML = `
                    <span class="test-status">${passed ? '✅' : '❌'}</span>
                    <span class="test-name">${suite.name} › ${test.name}</span>
                    <span class="test-duration">${duration}ms</span>
                    ${error ? `<div class="test-error">${error.message}</div>` : ''}
                `;
                results.appendChild(div);
            }
        }
    }
    
    // Update summary
    if (summary) {
        summary.innerHTML = `
            <div class="summary-stats">
                <span class="stat total">📊 ${testCount} tests</span>
                <span class="stat pass">✅ ${passCount} passed</span>
                <span class="stat fail">❌ ${failCount} failed</span>
                <span class="stat duration">⏱️ ${testResults.reduce((sum, r) => sum + parseFloat(r.duration), 0).toFixed(2)}ms</span>
            </div>
            <div class="summary-bar">
                <div class="bar-pass" style="width:${testCount > 0 ? (passCount / testCount * 100) : 0}%;"></div>
                <div class="bar-fail" style="width:${testCount > 0 ? (failCount / testCount * 100) : 0}%;"></div>
            </div>
        `;
    }
    
    return { total: testCount, passed: passCount, failed: failCount };
}

// ===== Test Helpers =====

export function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export function createMockState() {
    return {
        characters: [],
        timers: [],
        wiki: [],
        rollHistory: [],
        talents: [],
        chatHistory: [],
        encounters: [],
        npcs: [],
        hiddenRemoteIds: [],
        _nextId: 1,
        _nextTalentId: 1,
        _nextEncounterId: 1,
        _nextNpcId: 1
    };
}

export function createMockCharacter(id, name) {
    return {
        id: id || 'char-' + Date.now(),
        name: name || 'Test Character',
        body: 3,
        wits: 2,
        spirit: 1,
        presence: 1,
        skills: {},
        talents: [],
        assets: [],
        equipment: [],
        bonds: [],
        complications: [],
        harm: 0,
        fatigue: 0,
        boons: 0,
        vtt: false
    };
}

// ===== Mock WebSocket =====

export function createMockWebSocket() {
    const handlers = {};
    let isOpen = false;
    let messages = [];
    
    const ws = {
        readyState: 0,
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        
        send(data) {
            messages.push(data);
            // Simulate echo
            if (handlers['*']) {
                handlers['*'](JSON.parse(data));
            }
        },
        
        close() {
            isOpen = false;
            if (this.onclose) this.onclose({ code: 1000 });
        },
        
        // Test helpers
        _open() {
            isOpen = true;
            this.readyState = 1;
            if (this.onopen) this.onopen();
        },
        
        _receive(data) {
            if (this.onmessage) {
                this.onmessage({ data: JSON.stringify(data) });
            }
        },
        
        _getMessages() {
            return messages;
        },
        
        _clearMessages() {
            messages = [];
        },
        
        _registerHandler(type, handler) {
            handlers[type] = handler;
        },
        
        _close(code, reason) {
            if (this.onclose) this.onclose({ code, reason });
        }
    };
    
    return ws;
}

// ===== Mock Storage =====

export function createMockStorage() {
    const store = {};
    return {
        getItem(key) {
            return store[key] || null;
        },
        setItem(key, value) {
            store[key] = String(value);
        },
        removeItem(key) {
            delete store[key];
        },
        clear() {
            Object.keys(store).forEach(key => delete store[key]);
        },
        _getStore() {
            return store;
        }
    };
}

// ===== Run Tests on Load =====

export function initTestRunner() {
    // Override localStorage with mock for tests if not already
    if (typeof window !== 'undefined' && !window._originalLocalStorage) {
        window._originalLocalStorage = { ...localStorage };
    }
    
    // Add test button to UI
    const container = document.getElementById('test-container');
    if (container) {
        const btn = document.createElement('button');
        btn.className = 'btn btn-gold';
        btn.textContent = '▶ Run All Tests';
        btn.onclick = async () => {
            btn.disabled = true;
            btn.textContent = 'Running...';
            await runTests();
            btn.disabled = false;
            btn.textContent = '▶ Run All Tests';
        };
        container.appendChild(btn);
    }
}

// Export for use in tests
export default {
    describe,
    it,
    assert,
    assertEqual,
    assertDeepEqual,
    assertTrue,
    assertFalse,
    assertThrows,
    runTests,
    sleep,
    createMockState,
    createMockCharacter,
    createMockWebSocket,
    createMockStorage,
    initTestRunner
};

// ===== Node CLI Runner =====
// When this file is executed directly with `node tests/runner.js`, discover
// every tests/**/*.test.js file, import it (each import registers its
// describe()/it() blocks into TESTS above), run the whole suite headlessly,
// print a summary, and exit non-zero on failure so it works in CI.

async function runCli() {
    const { readdirSync } = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');

    const { existsSync } = await import('node:fs');
    const testsDir = path.dirname(fileURLToPath(import.meta.url));
    const suiteDirs = ['unit', 'integration'];

    // tests/content/ checks the published library (expansions, adventures,
    // regions, the GM Guide...). This repo ships only the core set; the full
    // library is laid over data/ by the fates-edge-docs site build, which
    // runs this suite with it in place. Run them whenever it is present.
    const fullLibrary = path.join(testsDir, '..', 'data', 'docs', 'gm-guide');
    if (existsSync(fullLibrary)) {
        suiteDirs.push('content');
    } else {
        console.log('Full content library not present: skipping tests/content/.');
    }

    for (const dirName of suiteDirs) {
        const fullDir = path.join(testsDir, dirName);
        let files = [];
        try {
            files = readdirSync(fullDir)
                .filter(f => f.endsWith('.test.js'))
                .sort();
        } catch {
            continue;
        }
        for (const file of files) {
            await import(path.join(fullDir, file));
        }
    }

    const summary = await runTests();

    console.log('');
    for (const result of testResults) {
        const icon = result.passed ? '✓' : '✗';
        console.log(`  ${icon} ${result.suite} › ${result.name} (${result.duration}ms)`);
        if (!result.passed && result.error) {
            console.log(`      ${result.error.message}`);
        }
    }

    console.log('');
    console.log(`${summary.passed}/${summary.total} passed, ${summary.failed} failed`);

    if (summary.failed > 0) {
        process.exitCode = 1;
    }
}

// NOTE: deliberately NOT using a top-level `await` here. Test files import
// `describe`/`it`/etc. from this same module ('../runner.js'), so running
// the CLI via dynamic import() while this module's own top-level evaluation
// is suspended on an await would deadlock (the circular re-import can't
// observe this module as "settled" until the pending top-level await
// resolves, but that await is itself waiting on the import). Firing the
// async work without awaiting it at the top level lets this module finish
// evaluating immediately, so the later circular imports resolve normally.
if (typeof process !== 'undefined' && process.argv[1]) {
    const { fileURLToPath } = await import('node:url');
    const path = await import('node:path');
    const thisFile = fileURLToPath(import.meta.url);
    const argvFile = path.isAbsolute(process.argv[1])
        ? process.argv[1]
        : path.resolve(process.cwd(), process.argv[1]);
    if (thisFile === argvFile) {
        runCli().catch(e => {
            console.error('Test runner crashed:', e);
            process.exitCode = 1;
        });
    }
}
