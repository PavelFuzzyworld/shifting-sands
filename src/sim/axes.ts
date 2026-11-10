// Ship axes. Y up; forward for heading psi is (-sin psi, -cos psi), right is (cos psi, -sin psi).
export const forward = (h: number): [number, number] => [-Math.sin(h), -Math.cos(h)]
export const right = (h: number): [number, number] => [Math.cos(h), -Math.sin(h)]
