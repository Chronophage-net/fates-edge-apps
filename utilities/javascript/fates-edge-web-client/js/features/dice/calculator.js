import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';

// Localised labels (keys under feature.dice.calculator.*).
const T = (key, params, fallback) => i18nText(`feature.dice.calculator.${key}`, params, fallback);

const MAX_DICE = 100;
const MAX_SIDES = 500;
const MAX_RESULTS = 500;

function parseExpression(source) {
    const text = source.trim();
    if (!text || text.length > 80) throw new Error(T('tooLong', null, "Enter a dice expression up to 80 characters long."));

    const token = /\s*([+-]?)\s*(?:(\d*)[dD](\d+)|(\d+))/gy;
    const terms = [];
    let cursor = 0;
    while (cursor < text.length) {
        token.lastIndex = cursor;
        const match = token.exec(text);
        if (!match || match.index !== cursor) throw new Error(T('unreadable', { rest: text.slice(cursor) }, "I couldn’t read the expression near “{{rest}}”."));
        if (terms.length && !match[1]) throw new Error(T('needSign', null, "Add a + or - between terms."));
        const sign = match[1] === '-' ? -1 : 1;
        if (match[3] !== undefined) {
            const count = Number(match[2] || 1);
            const sides = Number(match[3]);
            if (!count || count > MAX_DICE) throw new Error(T('diceRange', { max: MAX_DICE }, "Use between 1 and {{max}} dice per term."));
            if (!sides || sides > MAX_SIDES) throw new Error(T('sidesRange', { max: MAX_SIDES }, "Use dice with between 1 and {{max}} sides."));
            terms.push({ type: 'dice', count, sides, sign });
        } else {
            terms.push({ type: 'constant', value: sign * Number(match[4]) });
        }
        cursor = token.lastIndex;
    }
    if (!terms.length) throw new Error(T('empty', null, "Enter a dice expression, such as 2d6+1."));
    return terms;
}

function distributionFor(expression) {
    const terms = parseExpression(expression);
    let distribution = new Map([[0, 1]]);

    for (const term of terms) {
        if (term.type === 'constant') {
            distribution = new Map([...distribution].map(([value, chance]) => [value + term.value, chance]));
            continue;
        }
        for (let die = 0; die < term.count; die++) {
            const next = new Map();
            for (const [total, chance] of distribution) {
                for (let face = 1; face <= term.sides; face++) {
                    const value = total + face * term.sign;
                    next.set(value, (next.get(value) || 0) + chance / term.sides);
                }
            }
            if (next.size > MAX_RESULTS) throw new Error(T('tooMany', { max: MAX_RESULTS }, "That expression has more than {{max}} possible totals. Try a smaller pool."));
            distribution = next;
        }
    }
    return [...distribution].sort((a, b) => a[0] - b[0]);
}

function renderDistribution(output, expression, target) {
    output.replaceChildren();
    try {
        const values = distributionFor(expression);
        const maxChance = Math.max(...values.map(([, chance]) => chance));
        let summary = T('totals', { count: values.length }, "{{count}} possible totals");
        if (target !== '') {
            const threshold = Number(target);
            if (!Number.isSafeInteger(threshold)) throw new Error(T('wholeTarget', null, "The target must be a whole number."));
            const chance = values.reduce((sum, [value, probability]) => sum + (value >= threshold ? probability : 0), 0);
            summary = T('chanceSummary', { percent: (chance * 100).toFixed(chance * 100 < 1 ? 2 : 1), target: threshold, count: values.length }, "{{percent}}% chance to roll {{target}} or higher · {{count}} possible totals");
        }

        const summaryNode = document.createElement('p');
        summaryNode.className = 'calculator-summary';
        summaryNode.textContent = summary;
        output.append(summaryNode);

        const table = document.createElement('table');
        table.className = 'calculator-table';
        table.innerHTML = `<thead><tr><th scope="col">${escHtml(T('total', null, "Total"))}</th><th scope="col">${escHtml(T('chance', null, "Chance"))}</th><th scope="col">${escHtml(T('distribution', null, "Distribution"))}</th></tr></thead>`;
        const body = document.createElement('tbody');
        for (const [value, chance] of values) {
            const row = document.createElement('tr');
            const totalCell = document.createElement('th');
            totalCell.scope = 'row';
            totalCell.textContent = String(value);
            const chanceCell = document.createElement('td');
            chanceCell.textContent = `${(chance * 100).toFixed(chance * 100 < 1 ? 2 : 1)}%`;
            const barCell = document.createElement('td');
            const bar = document.createElement('span');
            bar.className = 'calculator-bar';
            bar.style.width = `${Math.max(1, chance / maxChance * 100)}%`;
            bar.setAttribute('aria-label', T('percentLabel', { percent: (chance * 100).toFixed(2) }, "{{percent}} percent"));
            barCell.append(bar);
            row.append(totalCell, chanceCell, barCell);
            body.append(row);
        }
        table.append(body);
        output.append(table);
    } catch (error) {
        const message = document.createElement('p');
        message.className = 'calculator-error';
        message.setAttribute('role', 'alert');
        message.textContent = error.message;
        output.append(message);
    }
}

export function addDiceCalculator(root) {
    const panel = document.createElement('details');
    panel.className = 'dice-calculator';
    panel.innerHTML = `
        <summary>${escHtml(T('title', null, "Dice Calculator"))}</summary>
        <div class="calculator-body">
            <div class="calculator-top">
                <form class="calculator-form">
                    <div class="field">
                        <label for="dice-calc-expression">${escHtml(T('expression', null, "Dice expression"))}</label>
                        <input id="dice-calc-expression" name="expression" type="text" value="2d6+1" maxlength="80" autocomplete="off" spellcheck="false" aria-describedby="dice-calc-example">
                    </div>
                    <p id="dice-calc-example" class="calculator-note">${escHtml(T('example', null, "For example:"))} <code>3d8+2</code></p>
                    <div class="field">
                        <label for="dice-calc-target">${escHtml(T('target', null, "Target (optional)"))}</label>
                        <input id="dice-calc-target" name="target" type="number" step="1" placeholder="${escHtml(T('targetPlaceholder', null, "Chance to meet or beat"))}">
                    </div>
                    <button class="btn btn-gold" type="submit">${escHtml(T('calculate', null, "Calculate"))}</button>
                </form>
                <aside class="calculator-syntax" aria-labelledby="dice-calc-syntax-title">
                    <h3 id="dice-calc-syntax-title">${escHtml(T('syntax', null, "Syntax"))}</h3>
                    <p><code>d20</code> ${escHtml(T('syntaxD20', null, "rolls one 20-sided die."))}</p>
                    <p><code>4d6</code> ${escHtml(T('syntax4d6', null, "rolls four six-sided dice."))}</p>
                    <p><code>2d8+1d4+3</code> ${escHtml(T('syntaxSum', null, "adds dice and a flat bonus."))}</p>
                    <p><code>3d6-2</code> ${escHtml(T('syntaxMinus', null, "subtracts a flat penalty. Use the target field for the chance of meeting or beating a total."))}</p>
                </aside>
            </div>
            <section class="calculator-output" aria-labelledby="dice-calc-output-title" aria-live="polite">
                <h3 id="dice-calc-output-title">${escHtml(T('output', null, "Output"))}</h3>
                <div class="calculator-results"></div>
            </section>
        </div>`;

    const form = panel.querySelector('.calculator-form');
    const expression = panel.querySelector('#dice-calc-expression');
    const target = panel.querySelector('#dice-calc-target');
    const output = panel.querySelector('.calculator-results');
    form.addEventListener('submit', event => {
        event.preventDefault();
        renderDistribution(output, expression.value, target.value);
    });
    renderDistribution(output, expression.value, target.value);
    root.append(panel);
}
