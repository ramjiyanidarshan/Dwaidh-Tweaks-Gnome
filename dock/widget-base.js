// Shared look for the desktop widgets.
import St from 'gi://St';

export const css = (c, alpha = 1) => `rgba(${c.join(',')},${alpha})`;

export class Card {
    constructor(host, width, height, params = {}) {
        this.host = host;
        this.actor = new St.BoxLayout({reactive: true, width, height, ...params});
    }

    cardStyle(extra = '') {
        const {card, edge} = this.colors;
        return `background-color: ${card}; border: 1px solid ${edge}; border-radius: ${this.host.px(24)}px; ${extra}`;
    }

    font(size, weight, alpha = 1, color = this.colors.text) {
        return `font-size: ${this.host.px(size)}px; font-weight: ${weight}; color: ${css(color, alpha)};`;
    }
}
