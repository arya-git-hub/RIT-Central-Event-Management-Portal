const mongoose = require('mongoose');

async function findByIdOrNumericId(Model, rawId) {
  if (rawId === undefined || rawId === null || rawId === '') return null;
  const str = String(rawId).trim();

  if (/^\d+$/.test(str)) {
    const doc = await Model.findOne({ id: Number(str) });
    if (doc) return doc;
  }

  if (mongoose.isValidObjectId(str)) {
    return Model.findById(str);
  }

  return null;
}

async function resolveDepartment(Department, departmentInput, departmentIdInput) {
  const candidate = departmentInput !== undefined && departmentInput !== null && departmentInput !== ''
    ? departmentInput
    : departmentIdInput;

  if (candidate === undefined || candidate === null || candidate === '') {
    return null;
  }

  if (typeof candidate === 'object' && candidate._id) {
    return Department.findById(candidate._id);
  }

  return findByIdOrNumericId(Department, candidate);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  findByIdOrNumericId,
  resolveDepartment,
  escapeRegex
};
