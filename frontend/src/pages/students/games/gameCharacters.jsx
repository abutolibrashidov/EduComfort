import React from 'react';

/*
 * Characters a player appears as in live games: Microsoft Fluent Emoji 3D pictures
 * (MIT, src/assets/characters/LICENSE) on a soft coloured disc.
 * Ids match CHARACTERS in the backend (services/games/profile.js).
 */
const FILES = import.meta.glob('../../../assets/characters/*.png', { eager: true, import: 'default' });
const srcOf = (id) => FILES[`../../../assets/characters/${id}.png`];

// id → disc colour, in the order the picker shows them
const DISCS = {
    deer: '#FCE9D2', skeleton: '#E4E7F2', fox: '#FFE4CC', panda: '#DFF3E8', cat: '#FFF1C9', owl: '#F1E6DA',
    robot: '#D9F2FF', alien: '#E2FBE7', ghost: '#EDE9FE', ninja: '#E3E5EE', astronaut: '#DCE7FF', dragon: '#DDF7EE',
    penguin: '#DFF1FF', frog: '#E8F8D8', lion: '#FFF1CC', unicorn: '#FDE7F3', bear: '#F5E6DA', wizard: '#E7E3FF',
    vampire: '#FDE2E4', superhero: '#E0EAFF', tiger: '#FFEBD1', koala: '#E9ECF2', monkey: '#F6E7DC', dog: '#FCEFD9',
    rabbit: '#FCE8EF', trex: '#E3F6DD', octopus: '#FFE1E6', shark: '#DCEEFB', pumpkin: '#FFE9D1', invader: '#EEE3FF',
};

export const CHARACTER_IDS = Object.keys(DISCS).filter((id) => srcOf(id));

/** A player's character on its disc; an unknown id falls back to the deer. */
export function Character({ id, size = 48, title }) {
    const key = srcOf(id) ? id : 'deer';
    return (
        <span role="img" aria-label={title || key} className="gm-character"
            style={{ width: size, height: size, background: DISCS[key] }}>
            <img src={srcOf(key)} alt="" draggable={false} loading="lazy" />
        </span>
    );
}
