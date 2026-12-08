import test from 'node:test';
import assert from 'node:assert/strict';
import '../python-runner.js';
const runner=globalThis.NimPythonRunner;
test('detects approved Python packages from imports and explicit requests',()=>{
 const code=['import numpy as np','import matplotlib.pyplot as plt'].join(String.fromCharCode(10));
 assert.deepEqual(runner.detectPackages(code),['numpy','matplotlib']);
 assert.deepEqual(runner.detectPackages('from PIL import Image',['pandas']),['numpy','pandas','pillow']);
 assert.deepEqual(runner.detectPackages('import sympy as sp',['scipy']),['numpy','scipy','sympy']);
});
test('rejects unknown explicitly requested Python packages',()=>{
 assert.throws(()=>runner.detectPackages('print(1)',['requests']),/未対応のPythonパッケージ/);
});

test('detects packages across comma-separated imports, dotted modules, and from-imports',()=>{
 const code=[
  'import numpy as np, pandas as pd',
  'import matplotlib.pyplot as plt',
  'from scipy.optimize import root',
  'from PIL import Image'
 ].join(String.fromCharCode(10));
 assert.deepEqual(runner.detectPackages(code),['numpy','pandas','matplotlib','scipy','pillow']);
});
test('adds NumPy as a shared dependency for SciPy and Pandas',()=>{
 assert.deepEqual(runner.detectPackages('print("ok")',['scipy']),['numpy','scipy']);
 assert.deepEqual(runner.detectPackages('print("ok")',['pandas']),['numpy','pandas']);
});
