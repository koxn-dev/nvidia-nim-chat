import test from 'node:test';
import assert from 'node:assert/strict';
import '../python-runner.js';
const runner=globalThis.NimPythonRunner;
test('detects approved Python packages from imports and explicit requests',()=>{
 const code=['import numpy as np','import matplotlib.pyplot as plt'].join(String.fromCharCode(10));
 assert.deepEqual(runner.detectPackages(code),['numpy','matplotlib']);
 assert.deepEqual(runner.detectPackages('from PIL import Image',['pandas']),['pandas','pillow']);
 assert.deepEqual(runner.detectPackages('import sympy as sp',['scipy']),['scipy','sympy']);
});
test('rejects unknown explicitly requested Python packages',()=>{
 assert.throws(()=>runner.detectPackages('print(1)',['requests']),/未対応のPythonパッケージ/);
});
