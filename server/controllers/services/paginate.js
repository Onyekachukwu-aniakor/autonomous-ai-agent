// Newest first unless told otherwise. _id breaks ties, so no record is repeated
// or skipped between pages.
export async function paginate(Model, filter, { page, limit, sort = { createdAt: -1, _id: -1 }, populate = [], select }) {
  const [items, total] = await Promise.all([
    Model.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(populate)
      .select(select)
      .lean(),
    Model.countDocuments(filter),
  ]);
  return { items, page, limit, total };
}
