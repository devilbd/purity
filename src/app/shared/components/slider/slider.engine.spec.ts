import { describe, it, expect } from 'vitest';
import {
    applySoftLimits,
    computeConnectSegments,
    computeTooltipClusters,
    countDecimals,
    formatSliderValue,
    generatePips,
    getStepsForHandles,
    normalizePadding,
    parseRangeStops,
    parseSliderValueInput,
    percentToValue,
    roundPrecision,
    snapValue,
    solveDragRange,
    solveHandleMove,
    valueToPercent,
} from './slider.engine';
import type { SliderRangeConfig } from './slider.types';

describe('Slider Engine (Pure Math & Constraints)', () => {
    describe('Precision & Padding Utilities', () => {
        it('should count decimals accurately including scientific notation', () => {
            expect(countDecimals(1)).toBe(0);
            expect(countDecimals(0.25)).toBe(2);
            expect(countDecimals(1e-5)).toBe(5);
        });

        it('should round IEEE-754 drift cleanly', () => {
            expect(roundPrecision(0.1 + 0.2, 1)).toBe(0.3);
            expect(roundPrecision(-0, 2)).toBe(0);
        });

        it('should normalize padding values', () => {
            expect(normalizePadding(10)).toEqual([10, 10]);
            expect(normalizePadding([5, 15])).toEqual([5, 15]);
            expect(normalizePadding(undefined)).toEqual([0, 0]);
        });
    });

    describe('Linear & Non-Linear Scale Conversions', () => {
        it('should convert linear values and percentages accurately', () => {
            expect(valueToPercent(50, 0, 100)).toBe(50);
            expect(valueToPercent(25, 0, 50)).toBe(50);
            expect(percentToValue(25, 0, 200)).toBe(50);
            expect(valueToPercent(-10, 0, 100)).toBe(0);
            expect(valueToPercent(150, 0, 100)).toBe(100);
        });

        it('should handle non-linear piecewise rangeConfig', () => {
            const rangeConfig: SliderRangeConfig = {
                min: [0],
                '10%': [500, 500],
                '50%': [4000, 1000],
                max: [10000],
            };

            const stops = parseRangeStops(rangeConfig);
            expect(stops.map((s) => s.percent)).toEqual([0, 10, 50, 100]);

            expect(valueToPercent(0, 0, 10000, rangeConfig)).toBe(0);
            expect(valueToPercent(500, 0, 10000, rangeConfig)).toBe(10);
            expect(valueToPercent(4000, 0, 10000, rangeConfig)).toBe(50);
            expect(valueToPercent(10000, 0, 10000, rangeConfig)).toBe(100);

            // Halfway in 10%..50% segment (30%) -> halfway between 500 and 4000 = 2250
            expect(percentToValue(30, 0, 10000, rangeConfig)).toBe(2250);
            expect(valueToPercent(2250, 0, 10000, rangeConfig)).toBe(30);
        });

        it('should map discrete options array to percentages and values', () => {
            const options = ['128MB', '256MB', '1GB', '8GB', '16GB', '32GB'];
            expect(valueToPercent(0, 0, 100, null, options)).toBe(0);
            expect(valueToPercent(5, 0, 100, null, options)).toBe(100);
            expect(percentToValue(40, 0, 100, null, options)).toBe(2);
            expect(formatSliderValue(2, null, options)).toBe('1GB');
            expect(parseSliderValueInput('8GB', null, options)).toBe(3);
        });
    });

    describe('Step Snapping & getStepsForHandles', () => {
        it('should snap to linear steps without floating point drift', () => {
            expect(snapValue(0.30000000000000004, 0, 1, 0.1)).toBe(0.3);
            expect(snapValue(17, 5, 25, 4)).toBe(17);
            expect(snapValue(18.9, 5, 25, 4)).toBe(17);
            expect(snapValue(19.1, 5, 25, 4)).toBe(21);
        });

        it('should snap to explicit breakpoints when snap=true', () => {
            const rangeConfig: SliderRangeConfig = {
                min: [0],
                '20%': [100],
                '60%': [500],
                max: [1000],
            };
            expect(snapValue(250, 0, 1000, 1, rangeConfig, true)).toBe(100);
            expect(snapValue(350, 0, 1000, 1, rangeConfig, true)).toBe(500);
        });

        it('should compute [downStep, upStep] per handle via getStepsForHandles', () => {
            expect(getStepsForHandles([0, 50, 100], 0, 100, 5)).toEqual([
                [null, 5],
                [5, 5],
                [5, null],
            ]);

            const rangeConfig: SliderRangeConfig = {
                min: [0, 100],
                '50%': [500, 500],
                max: [2000],
            };
            expect(getStepsForHandles([500], 0, 2000, 1, rangeConfig)).toEqual([[100, 500]]);
        });
    });

    describe('Constraint Solver (margin, limit, padding, unconstrained, drag, softLimits)', () => {
        it('should enforce margin and limit between handles', () => {
            const opts = {
                min: 0,
                max: 100,
                step: 1,
                margin: 10,
                limit: 40,
                padding: 0,
                unconstrained: false,
            };

            // Handle 0 cannot get closer than 10 to Handle 1 (70) -> max 60
            expect(solveHandleMove([30, 70], 0, 68, opts)).toEqual([60, 70]);
            // Handle 0 cannot go further than limit 40 from Handle 1 (70) -> min 30
            expect(solveHandleMove([40, 70], 0, 10, opts)).toEqual([30, 70]);
        });

        it('should enforce track padding insets', () => {
            const opts = {
                min: 0,
                max: 100,
                step: 1,
                margin: 0,
                limit: Infinity,
                padding: [10, 15] as [number, number],
                unconstrained: false,
            };

            expect(solveHandleMove([50], 0, 2, opts)).toEqual([10]);
            expect(solveHandleMove([50], 0, 95, opts)).toEqual([85]);
        });

        it('should allow handles to cross when unconstrained=true', () => {
            const opts = {
                min: 0,
                max: 100,
                step: 1,
                margin: 10,
                limit: 20,
                padding: 0,
                unconstrained: true,
            };

            expect(solveHandleMove([20, 80], 0, 90, opts)).toEqual([90, 80]);
        });

        it('should translate fixed-span range on connect drag without squishing at bounds', () => {
            const dragOpts = {
                min: 0,
                max: 100,
                step: 1,
                margin: 5,
                padding: 0,
            };

            expect(solveDragRange([20, 50], 0, 1, 15, dragOpts)).toEqual([35, 65]);
            // Pushing past max (100) clamps to [70, 100] preserving 30-unit width
            expect(solveDragRange([20, 50], 0, 1, 70, dragOpts)).toEqual([70, 100]);
            // Pushing below min (0) clamps to [0, 30]
            expect(solveDragRange([20, 50], 0, 1, -40, dragOpts)).toEqual([0, 30]);
        });

        it('should bounce back soft limits on release', () => {
            expect(applySoftLimits([5, 95], [15, 85], 1, 0, 100)).toEqual([15, 85]);
            expect(applySoftLimits([20, 80], [15, 85], 1, 0, 100)).toEqual([20, 80]);
        });
    });

    describe('Connect Segments, Pips & Merged Tooltips', () => {
        it('should compute connect segments for lower, upper, range, and connectFromCenter', () => {
            const lower = computeConnectSegments([40], 'lower', ['#3584e4'], ['tap']);
            expect(lower[0]).toMatchObject({ startPercent: 0, sizePercent: 40, connected: true, draggable: false });
            expect(lower[1]).toMatchObject({ connected: false });

            const rangeSegs = computeConnectSegments([20, 70], true, [], ['tap', 'drag']);
            expect(rangeSegs[1]).toMatchObject({ startPercent: 20, sizePercent: 50, connected: true, draggable: true });

            const centerNeg = computeConnectSegments([25], 'lower', [], ['tap'], true, 50);
            expect(centerNeg[0]).toMatchObject({ startPercent: 25, sizePercent: 25, connected: true });

            const centerPos = computeConnectSegments([80], 'lower', [], ['tap'], true, 50);
            expect(centerPos[0]).toMatchObject({ startPercent: 50, sizePercent: 30, connected: true });
        });

        it('should generate pips for range, steps, positions, count, and values modes', () => {
            const rangePips = generatePips({ mode: 'range' }, { min: 0, max: 100, step: 10 });
            expect(rangePips.map((p) => p.value)).toEqual([0, 100]);

            const stepPips = generatePips({ mode: 'steps' }, { min: 0, max: 50, step: 10 });
            expect(stepPips.map((p) => p.value)).toEqual([0, 10, 20, 30, 40, 50]);

            const posPips = generatePips({ mode: 'positions', values: [0, 50, 100] }, { min: 0, max: 200, step: 1 });
            expect(posPips.map((p) => p.value)).toEqual([0, 100, 200]);

            const countPips = generatePips({ mode: 'count', values: [5] }, { min: 0, max: 100, step: 1 });
            expect(countPips.map((p) => p.value)).toEqual([0, 25, 50, 75, 100]);

            const valPips = generatePips(
                { mode: 'values', values: [10, 40, 90], filter: (v, t) => (v === 40 ? -1 : t) },
                { min: 0, max: 100, step: 1 },
            );
            expect(valPips.map((p) => p.value)).toEqual([10, 90]);
        });

        it('should merge tooltips within mergeThreshold and separate them outside threshold', () => {
            const merged = computeTooltipClusters({
                values: [45, 55],
                percentages: [45, 55],
                formatted: ['45', '55'],
                tooltips: true,
                mergeTooltips: true,
                mergeThreshold: 15,
                mergeSeparator: ' - ',
                activeHandleIndex: null,
                hoveredHandleIndex: null,
                isDragging: false,
            });
            expect(merged.clusters).toHaveLength(1);
            expect(merged.clusters[0]).toMatchObject({ centerPercent: 50, text: '45 - 55', visible: true });
            expect(merged.perHandle[0]).toMatchObject({ isMerged: true, isHidden: false, deltaPercent: 5, text: '45 - 55' });
            expect(merged.perHandle[1]).toMatchObject({ isHidden: true });

            const separated = computeTooltipClusters({
                values: [20, 80],
                percentages: [20, 80],
                formatted: ['20', '80'],
                tooltips: true,
                mergeTooltips: true,
                mergeThreshold: 15,
                mergeSeparator: ' - ',
                activeHandleIndex: null,
                hoveredHandleIndex: null,
                isDragging: false,
            });
            expect(separated.clusters).toHaveLength(2);
            expect(separated.perHandle[0]).toMatchObject({ isMerged: false, isHidden: false, text: '20' });
            expect(separated.perHandle[1]).toMatchObject({ isMerged: false, isHidden: false, text: '80' });
        });
    });
});
