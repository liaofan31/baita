// Drawable: geometry + material (material objects are owned by the renderer layer).

import { Object3D } from './Object3D.js';
import { BufferGeometry } from '../geometry/BufferGeometry.js';
import { InstancedBufferAttribute } from '../geometry/BufferAttribute.js';
import { Matrix4 } from '../math/Matrix4.js';
import { Box3 } from '../math/Box3.js';
import { Sphere } from '../math/Sphere.js';

export class Mesh extends Object3D {

	constructor( geometry = new BufferGeometry(), material = null ) {

		super();
		this.type = 'Mesh';
		this.geometry = geometry;
		this.material = material;
		this.count = 1; // instance count (three.js r17x+ Mesh.count)

	}

	copy( source, recursive ) {

		super.copy( source, recursive );
		this.material = Array.isArray( source.material ) ? source.material.slice() : source.material;
		this.geometry = source.geometry;
		this.count = source.count;
		return this;

	}

}

Mesh.prototype.isMesh = true;

const _m = /*@__PURE__*/ new Matrix4();
const _box = /*@__PURE__*/ new Box3();
const _sphere = /*@__PURE__*/ new Sphere();

// `count` instances with per-instance matrices (and optional colors).
export class InstancedMesh extends Mesh {

	constructor( geometry, material, count ) {

		super( geometry, material );
		this.type = 'InstancedMesh';
		this.instanceMatrix = new InstancedBufferAttribute( new Float32Array( count * 16 ), 16 );
		// Per-instance local-space offset ( x, y, z, 1 ) that the instance had *last* frame.
		// The temporal filter needs the instance's own motion, and `draw.prevModel * im` cannot
		// express it (im is this frame's matrix). The renderer rebuilds the previous model as
		// `prevModel * im * translate( -offset )`, so an instance that animates on its own — a
		// merit pagoda rising into place — gets a real motion vector instead of being treated as
		// static, which is what left a ghost of its old position across the new frame.
		this.instancePrev = new InstancedBufferAttribute( new Float32Array( count * 4 ), 4 );
		this.instanceColor = null;
		this.count = count;
		this.boundingBox = null;
		this.boundingSphere = null;
		for ( let i = 0; i < count; i ++ ) this.setMatrixAt( i, _m.identity() );

	}

	getMatrixAt( i, m ) { return m.fromArray( this.instanceMatrix.array, i * 16 ); }
	setMatrixAt( i, m ) { m.toArray( this.instanceMatrix.array, i * 16 ); }
	getColorAt( i, c ) { return c.fromArray( this.instanceColor.array, i * 3 ); }

	setColorAt( i, c ) {

		if ( this.instanceColor === null ) {

			this.instanceColor = new InstancedBufferAttribute( new Float32Array( this.instanceMatrix.count * 3 ).fill( 1 ), 3 );

		}

		c.toArray( this.instanceColor.array, i * 3 );

	}

	// Local-space bounds of all `count` instances.
	computeBoundingBox() {

		const g = this.geometry;
		if ( this.boundingBox === null ) this.boundingBox = new Box3();
		if ( g.boundingBox === null ) g.computeBoundingBox();
		this.boundingBox.makeEmpty();
		for ( let i = 0; i < this.count; i ++ ) {

			this.getMatrixAt( i, _m );
			_box.copy( g.boundingBox ).applyMatrix4( _m );
			this.boundingBox.union( _box );

		}

	}

	computeBoundingSphere() {

		const g = this.geometry;
		if ( this.boundingSphere === null ) this.boundingSphere = new Sphere();
		if ( g.boundingSphere === null ) g.computeBoundingSphere();
		this.boundingSphere.makeEmpty();
		for ( let i = 0; i < this.count; i ++ ) {

			this.getMatrixAt( i, _m );
			_sphere.copy( g.boundingSphere ).applyMatrix4( _m );
			this.boundingSphere.union( _sphere );

		}

	}

	copy( source, recursive ) {

		super.copy( source, recursive );
		this.instanceMatrix.copy( source.instanceMatrix );
		if ( source.instancePrev ) this.instancePrev.copy( source.instancePrev );
		if ( source.instanceColor !== null ) this.instanceColor = source.instanceColor.clone();
		this.count = source.count;
		if ( source.boundingBox !== null ) this.boundingBox = source.boundingBox.clone();
		if ( source.boundingSphere !== null ) this.boundingSphere = source.boundingSphere.clone();
		return this;

	}

	clone( recursive ) { return new InstancedMesh( this.geometry, this.material, this.count ).copy( this, recursive ); }

	dispose() { this.dispatchEvent( { type: 'dispose' } ); }

}

InstancedMesh.prototype.isInstancedMesh = true;
