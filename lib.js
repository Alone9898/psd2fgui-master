"use strict";

const PSD = require('psd');
const fs = require('fs-extra');
const path = require('path');
const crypto = require('crypto');
const xmlbuilder = require('xmlbuilder');

const componentPrefix = 'Com';
const commonButtonPrefix = 'Button';
const checkButtonPrefix = 'CheckButton';
const radioButtonPrefix = 'RadioButton';
const buttonStatusSuffix = ['@up', '@down', '@over', '@selectedOver'];

exports.constants = {
    NO_PACK: 1,
    IGNORE_FONT: 2
};

let targetPackage;

function genBuildId() {
    const magicNumber = Math.floor(Math.random() * 36).toString(36).substr(0, 1);
    const s1 = '0000' + Math.floor(Math.random() * 1679616).toString(36);
    const s2 = '000' + Math.floor(Math.random() * 46656).toString(36);
    let count = 0;
    for (let i = 0; i < 4; i++) {
        const c = Math.floor(Math.random() * 26);
        count += Math.pow(26, i) * (c + 10);
    }
    count += Math.floor(Math.random() * 1000000) + Math.floor(Math.random() * 222640);
    return magicNumber + s1.substr(s1.length - 4) + s2.substr(s2.length - 3) + count.toString(36);
}

function convertToHtmlColor(rgbaArray, includingAlpha) {
    let result = '#';
    let str;
    if (includingAlpha) {
        str = rgbaArray[3].toString(16);
        if (str.length === 1) str = '0' + str;
        result += str;
    }
    for (let i = 0; i < 3; i++) {
        str = rgbaArray[i].toString(16);
        if (str.length === 1) str = '0' + str;
        result += str;
    }
    return result;
}

function UIPackage(basePath, buildId) {
    this.id = buildId.substr(0, 8);
    this.itemIdBase = buildId.substr(8);
    this.nextItemIndex = 0;
    this.getNextItemId = function () {
        return this.itemIdBase + (this.nextItemIndex++).toString(36);
    };
    this.basePath = basePath;
    this.resources = [];
    this.sameDataTestHelper = {};
    this.sameNameTestHelper = {};
}

function createPackageItem(type, fileName, data) {
    let dataForHash = (type === 'image') ? Buffer.from(data.get('image').pixelData) : data;
    const hash = crypto.createHash('md5').update(dataForHash).digest('hex');
    let item = targetPackage.sameDataTestHelper[hash];
    
    if (!item) {
        item = { type: type, id: targetPackage.getNextItemId(), data: data };
        let i = fileName.lastIndexOf('.');
        let basename = fileName.substr(0, i).replace(/[\@\'\"\\\/\b\f\n\r\t\$\%\*\:\?\<\>\|]/g, '_');
        let ext = fileName.substr(i);

        while (targetPackage.sameNameTestHelper[basename] !== undefined) {
            let j = targetPackage.sameNameTestHelper[basename];
            targetPackage.sameNameTestHelper[basename] = j + 1;
            basename = basename + '_' + j;
        }
        targetPackage.sameNameTestHelper[basename] = 1;
        
        item.name = basename + ext;
        // 如果是图片，指定内部路径为 /img/
        item.path = (type === 'image') ? '/img/' : '/';
        
        targetPackage.resources.push(item);
        targetPackage.sameDataTestHelper[hash] = item;
    }
    return item;
}

function parseNode(aNode, rootNode, displayList, onElementCallback) {
    let child, packageItem, instProps, str;
    const nodeName = aNode.get('name');
    let specialUsage;
    if (nodeName.indexOf('@title') !== -1) specialUsage = 'title';
    else if (nodeName.indexOf('@icon') !== -1) specialUsage = 'icon';

    if (aNode.isGroup()) {
        if (nodeName.indexOf(componentPrefix) === 0) {
            packageItem = createComponent(aNode);
            child = xmlbuilder.create('component');
            str = 'n' + (displayList.children.length + 1);
            child.att('id', str + '_' + targetPackage.itemIdBase).att('name', specialUsage || str);
            child.att('src', packageItem.id).att('fileName', packageItem.name);
            child.att('xy', (aNode.left - rootNode.left) + ',' + (aNode.top - rootNode.top));
        } else if (nodeName.indexOf(commonButtonPrefix) === 0 || nodeName.indexOf(checkButtonPrefix) === 0 || nodeName.indexOf(radioButtonPrefix) === 0) {
            instProps = {};
            packageItem = createButton(aNode, instProps);
            child = xmlbuilder.create('component');
            str = 'n' + (displayList.children.length + 1);
            child.att('id', str + '_' + targetPackage.itemIdBase).att('name', specialUsage || str);
            child.att('src', packageItem.id).att('fileName', packageItem.name);
            child.att('xy', (aNode.left - rootNode.left) + ',' + (aNode.top - rootNode.top));
            child.ele({ Button: instProps });
        } else {
            const children = aNode.children();
            for (let i = children.length - 1; i >= 0; i--) {
                parseNode(children[i], rootNode, displayList, onElementCallback);
            }
        }
    } else {
        const typeTool = aNode.get('typeTool');
        if (typeTool) {
            child = xmlbuilder.create('text');
            str = 'n' + (displayList.children.length + 1);
            child.att('id', str + '_' + targetPackage.itemIdBase).att('name', specialUsage || str);
            child.att('text', typeTool.textValue);
            if (specialUsage === 'title') {
                child.att('xy', '0,' + (aNode.top - rootNode.top - 4));
                child.att('size', rootNode.width + ',' + (aNode.height + 8));
                child.att('align', 'center');
            } else {
                child.att('xy', (aNode.left - rootNode.left - 4) + ',' + (aNode.top - rootNode.top - 4));
                child.att('size', (aNode.width + 8) + ',' + (aNode.height + 8));
                str = typeTool.alignment()[0];
                if (str !== 'left') child.att('align', str);
            }
            child.att('vAlign', 'middle').att('autoSize', 'none');
            if (!(targetPackage.exportOption & exports.constants.IGNORE_FONT)) child.att('font', typeTool.fonts()[0]);
            child.att('fontSize', typeTool.sizes()[0]);
            child.att('color', convertToHtmlColor(typeTool.colors()[0]));
        } else if (!aNode.isEmpty()) {
            packageItem = createImage(aNode);
            child = xmlbuilder.create(specialUsage === 'icon' ? 'loader' : 'image');
            str = 'n' + (displayList.children.length + 1);
            child.att('id', str + '_' + targetPackage.itemIdBase).att('name', specialUsage || str);
            child.att('xy', (aNode.left - rootNode.left) + ',' + (aNode.top - rootNode.top));
            if (specialUsage === 'icon') {
                child.att('size', aNode.width + ',' + aNode.height);
                child.att('url', 'ui://' + targetPackage.id + packageItem.id);
            } else {
                child.att('src', packageItem.id);
            }
            child.att('fileName', packageItem.name);
        }
    }

    if (child) {
        const opacity = aNode.get('opacity');
        if (opacity < 255) child.att('alpha', (opacity / 255).toFixed(2));
        if (onElementCallback) onElementCallback(child, aNode);
        displayList.importDocument(child);
    }
}

function createComponent(aNode, name) {
    const component = xmlbuilder.create('component');
    component.att('size', aNode.get('width') + ',' + aNode.get('height'));
    const displayList = component.ele('displayList');
    const children = aNode.children();
    for (let i = children.length - 1; i >= 0; i--) {
        parseNode(children[i], aNode, displayList);
    }
    return createPackageItem('component', (name || aNode.get('name')) + '.xml', component.end({ pretty: true }));
}

function createButton(aNode, instProps) {
    const component = xmlbuilder.create('component');
    component.att('size', aNode.get('width') + ',' + aNode.get('height')).att('extention', 'Button');
    const images = [];
    const imagePages = [];
    aNode.descendants().forEach(childNode => {
        const nodeName = childNode.get('name');
        buttonStatusSuffix.forEach((suffix, idx) => {
            if (nodeName.indexOf(suffix) !== -1) images[idx] = childNode;
        });
    });
    buttonStatusSuffix.forEach((_, i) => {
        imagePages[i] = [];
        if (!images[i]) imagePages[i === 3 && images[1] ? 1 : 0].push(i);
        else imagePages[i].push(i);
    });

    const onElementCallback = (child, node) => {
        const idx = images.indexOf(node);
        if (idx !== -1) child.ele('gearDisplay').att('controller', 'button').att('pages', imagePages[idx].join(','));
        if (node.get('name').indexOf('@title') !== -1 && child.attributes['text']) {
            instProps['@title'] = child.attributes['text'].value;
            child.removeAttribute('text');
        } else if (node.get('name').indexOf('@icon') !== -1 && child.attributes['url']) {
            instProps['@icon'] = child.attributes['url'].value;
            child.removeAttribute('url');
        }
    };

    component.ele('controller').att('name', 'button').att('pages', '0,up,1,down,2,over,3,selectedOver');
    const displayList = component.ele('displayList');
    const children = aNode.children();
    for (let i = children.length - 1; i >= 0; i--) {
        parseNode(children[i], aNode, displayList, onElementCallback);
    }
    const extension = component.ele('Button');
    if (aNode.get('name').indexOf(checkButtonPrefix) === 0) {
        extension.att('mode', 'Check');
        instProps['@checked'] = 'true';
    } else if (aNode.get('name').indexOf(radioButtonPrefix) === 0) extension.att('mode', 'Radio');
    return createPackageItem('component', aNode.get('name') + '.xml', component.end({ pretty: true }));
}

function createImage(aNode, scale9Grid) {
    const packageItem = createPackageItem('image', aNode.get('name') + '.png', aNode);
    if (scale9Grid) {
        packageItem.scale = '9grid';
        packageItem.scale9Grid = scale9Grid;
    }
    return packageItem;
}

exports.convert = async function (psdFile, outputDir, option, buildId) {
    if (!option) option = 0;
    if (!buildId) buildId = genBuildId();

    const finalPath = path.resolve(outputDir);
    // 确保 img 目录存在
    const imgPath = path.join(finalPath, 'img');
    await fs.ensureDir(imgPath);

    const psd = PSD.fromFile(psdFile);
    psd.parse();

    targetPackage = new UIPackage(finalPath, buildId);
    targetPackage.exportOption = option;

    createComponent(psd.tree(), path.parse(psdFile).name);

    const pkgDesc = xmlbuilder.create('packageDescription');
    pkgDesc.att('id', targetPackage.id);
    const resourcesNode = pkgDesc.ele('resources');
    const savePromises = [];

    targetPackage.resources.forEach((item) => {
        const resNode = resourcesNode.ele(item.type);
        resNode.att('id', item.id).att('name', item.name).att('path', item.path);
        
        if (item.type === 'image' && item.scale9Grid) {
            resNode.att('scale', '9grid').att('scale9Grid', item.scale9Grid);
        }

        // 根据 path 决定物理存放路径
        const fullFilePath = path.join(targetPackage.basePath, item.path, item.name);
        if (item.type === 'image') {
            savePromises.push(item.data.saveAsPng(fullFilePath));
        } else {
            savePromises.push(fs.writeFile(fullFilePath, item.data));
        }
    });

    savePromises.push(fs.writeFile(path.join(targetPackage.basePath, 'package.xml'), pkgDesc.end({ pretty: true })));
    await Promise.all(savePromises);
    return buildId;
};