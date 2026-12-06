import React from 'react';
import styles from './debug-timeline.css';
import {EVENT_TYPES, TRACK_HEIGHT} from './constants.ts';
import PropTypes from 'prop-types';
import Icon from './icon.jsx';

const CategoryItem = ({category, eventKeys}) => {
    const colorClass = styles[category.color];
    const broadcastName = category.id === EVENT_TYPES.BROADCAST ? category.options.broadcastName.value : null;
    const label = broadcastName ? `${category.name}: ${broadcastName}` : category.name;

    return (
        <div className={styles.categoryGroup}>
            <div
                className={styles.categoryItem}
                title={label}
                style={{
                    height: `${TRACK_HEIGHT}px`,
                    minHeight: `${TRACK_HEIGHT}px`
                }}
            >
            <div className={styles.categoryItemIcon}>
                <Icon
                    category={category}
                    isEvent={false}
                />
            </div>
            <div className={styles.categoryItemText}>
                <span className={styles.categoryItemLabel}>{label}</span>
            </div>
            <div
                className={`${styles.categoryItemColor} ${colorClass}`}
            />
            </div>
            {category.id === EVENT_TYPES.EVENTS && eventKeys.map(key => (
                <div
                    key={key}
                    className={styles.categorySubrow}
                    style={{height: `${TRACK_HEIGHT}px`}}
                >
                    {key}
                </div>
            ))}
        </div>
    );
};

CategoryItem.propTypes = {
    category: PropTypes.shape({
        id: PropTypes.number.isRequired,
        name: PropTypes.string.isRequired,
        icon: PropTypes.string.isRequired,
        color: PropTypes.string.isRequired,
        // eslint-disable-next-line react/forbid-prop-types
        options: PropTypes.object.isRequired
    }).isRequired,
    eventKeys: PropTypes.arrayOf(PropTypes.string).isRequired
};

const Category = ({categories, eventKeys = []}) => (
    <div className={styles.categoryList}>
        {categories.map((category, index) => (
            <CategoryItem
                key={index}
                category={category}
                eventKeys={eventKeys}
            />
        ))}
    </div>
);

Category.propTypes = {
    categories: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.number.isRequired,
        name: PropTypes.string.isRequired,
        icon: PropTypes.string.isRequired,
        color: PropTypes.string.isRequired,
        // eslint-disable-next-line react/forbid-prop-types
        options: PropTypes.object.isRequired
    })).isRequired,
    eventKeys: PropTypes.arrayOf(PropTypes.string)
};

export default Category;
