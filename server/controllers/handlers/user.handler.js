import * as userService from '../services/user.service.js';

const publicUser = ({ _id, name, email, role, active }) => ({ _id, name, email, role, active });

export async function listUsers(req, res) {
  const users = await userService.listUsers();
  res.json({ users: users.map((user) => publicUser({ active: true, ...user })) });
}

export async function createUser(req, res) {
  res.status(201).json({ user: publicUser(await userService.createUser(req.valid.body)) });
}

export async function updateUser(req, res) {
  const { params, body } = req.valid;
  res.json({ user: publicUser(await userService.updateUser(params.id, body, req.user._id)) });
}
